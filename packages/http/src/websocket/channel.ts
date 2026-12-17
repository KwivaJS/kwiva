// Channels — pub/sub topics over WebSocket (11-server.md).
//
// `channel(name)` declares (or returns) the named topic; `.policy(check)`
// records an access gate evaluated with the connection's session at
// subscribe time. `broadcast(name, payload)` emits server-side (services,
// jobs, other controllers). The per-connection handle (`ctx.channel`)
// subscribes this connection: `yield* channel.subscribe('posts')`.

import { KwivaError } from "@kwivajs/core";

import { broadcast as hubBroadcast, subscribe as hubSubscribe } from "./hub.js";
import { AsyncQueue } from "./queue.js";

export type PolicyFn = (ctx: {
  session: unknown;
}) => boolean | Promise<boolean>;

export interface Channel {
  readonly name: string;
  policy(fn: PolicyFn): Channel;
  _policy?: PolicyFn;
}

/** Per-connection channel handle (what WS handlers receive as `channel`). */
export interface ChannelHandle {
  subscribe(topic: string): AsyncGenerator<unknown>;
}

const registry = new Map<string, Channel>();

export function channel(name: string): Channel {
  const existing = registry.get(name);
  if (existing !== undefined) return existing;
  const c: Channel = {
    name,
    policy(fn: PolicyFn) {
      (this as Channel)._policy = fn;
      return this;
    },
  };
  registry.set(name, c);
  return c;
}

export function broadcast(name: string, payload: unknown): void {
  hubBroadcast(name, payload);
}

/**
 * Build the per-connection channel handle. `getSession` reads the live
 * session (null until M5 auth); `onCleanup` registers per-subscription
 * teardown to run when the socket closes.
 */
export function createChannelHandle(options: {
  getSession: () => unknown;
  onCleanup: (fn: () => void) => void;
}): ChannelHandle {
  return {
    subscribe(topic: string): AsyncGenerator<unknown> {
      const declared = registry.get(topic);
      const policy = declared?._policy;
      const queue = new AsyncQueue<unknown>();
      const unsub = hubSubscribe(topic, (message) => queue.push(message));
      let settled = false;
      const cleanup = (): void => {
        if (settled) return;
        settled = true;
        unsub();
        queue.close();
      };
      options.onCleanup(cleanup);
      const verdict: Promise<boolean> =
        policy === undefined
          ? Promise.resolve(true)
          : Promise.resolve()
              .then(() => policy({ session: options.getSession() }))
              .catch(() => false);
      async function* feed(): AsyncGenerator<unknown> {
        let ok = false;
        try {
          ok = await verdict;
        } catch {
          ok = false;
        }
        if (!ok) {
          cleanup();
          throw new KwivaError(
            "FORBIDDEN",
            `Channel policy denied topic "${topic}"`
          );
        }
        try {
          yield* queue;
        } finally {
          cleanup();
        }
      }
      return feed();
    },
  };
}

export function resetChannels(): void {
  registry.clear();
}
