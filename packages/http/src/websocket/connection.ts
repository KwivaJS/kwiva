// WebSocket connection — the live-connection state machine: `open` seeds the
// ctx + pub/sub handles and drives the user generator; `message` feeds client
// frames into `yield`; `close` runs per-connection cleanup and retires the
// generator.

import {
  authScopeOf,
  provideConfig,
  runWithAuth,
  runWithContext,
  runWithRequest,
  type AppContext,
} from "@kwiva/core";

import type { RouteDefinition } from "../controller/define-controller";
import { tryGetKwiva, type HttpContext } from "../pipeline/context";
import { createChannelHandle, type ChannelHandle } from "./channel";
import { createPresenceHandle, type PresenceHandle } from "./presence";
import { AsyncQueue } from "./queue";
import { upgraded, type UpgradeSource } from "./upgrade";

/** Handler ctx for WS routes: HTTP ctx plus the socket and pub/sub handles. */
export interface WsContext extends HttpContext {
  ws: unknown;
  presence: PresenceHandle;
  channel: ChannelHandle;
}

interface ConnState {
  kwiva: HttpContext;
  inbound: AsyncQueue<unknown>;
  cleanups: Array<() => void>;
  gen?: AsyncGenerator<unknown, unknown, unknown>;
  closed: boolean;
}

/**
 * Live connections. Keyed by `ws.data` — Elysia 2 hands a fresh `ws` wrapper
 * to each hook (`open`/`message`/`close` identities differ), but `ws.data`
 * is the same object for the lifetime of the connection.
 */
const conns = new WeakMap<object, ConnState>();

function connKey(ws: object): object {
  return (ws as { data?: object }).data ?? ws;
}

/** Refuse a connection whose validated upgrade ctx is missing. */
function refuse(ws: object): void {
  try {
    (ws as { close?: (code?: number, reason?: string) => void }).close?.(
      1008,
      "upgrade context missing"
    );
  } catch {
    // Socket already gone.
  }
}

function decodeBody(body: unknown): unknown {
  if (typeof body === "string") {
    try {
      return JSON.parse(body) as unknown;
    } catch {
      return body;
    }
  }
  if (body instanceof Uint8Array) {
    const text = new TextDecoder().decode(body);
    try {
      return JSON.parse(text) as unknown;
    } catch {
      return text;
    }
  }
  if (body instanceof ArrayBuffer) {
    const text = new TextDecoder().decode(new Uint8Array(body));
    try {
      return JSON.parse(text) as unknown;
    } catch {
      return text;
    }
  }
  return body;
}

function send(ws: { send(data: string): unknown }, value: unknown): void {
  try {
    ws.send(typeof value === "string" ? value : JSON.stringify(value));
  } catch {
    // Socket already closed — the driver/close path handles teardown.
  }
}

/** Run a returned cleanup (`return () => …` from the generator). */
async function finish(value: unknown): Promise<void> {
  if (typeof value === "function") {
    try {
      await (value as () => unknown)();
    } catch {
      // Cleanup failures never propagate to the socket.
    }
  }
}

/** Drive the user generator: yields → client, client messages → `yield`. */
async function drive(state: ConnState, route: RouteDefinition): Promise<void> {
  const ws = (state.kwiva as WsContext).ws as {
    send(data: string): unknown;
    close(code?: number, reason?: string): void;
  };
  let gen: AsyncGenerator<unknown, unknown, unknown>;
  try {
    const started = await route.ws?.(state.kwiva);
    if (started === undefined || started === null) return;
    if (typeof (started as AsyncGenerator<unknown>).next !== "function") {
      send(ws, started);
      return;
    }
    gen = started as AsyncGenerator<unknown, unknown, unknown>;
  } catch {
    try {
      ws.close(1011, "handler failed");
    } catch {
      // ignore
    }
    return;
  }
  state.gen = gen;
  let input: unknown = undefined;
  while (!state.closed) {
    let step: IteratorResult<unknown>;
    try {
      step = await gen.next(input);
    } catch {
      try {
        ws.close(1011, "handler failed");
      } catch {
        // ignore
      }
      break;
    }
    if (step.done === true) {
      await finish(step.value);
      break;
    }
    if (step.value !== undefined) send(ws, step.value);
    input = state.closed ? undefined : await state.inbound.take();
  }
  // A returned generator completes the stream: close cleanly so neither side
  // lingers (the client's close event still runs its own teardown).
  if (!state.closed) {
    try {
      ws.close(1000, "stream completed");
    } catch {
      // Socket already gone — teardown is best-effort.
    }
  }
}

/** `open`: seed the connection state + handles, then drive the generator. */
export function openConnection(
  ws: object,
  appCtx: AppContext,
  route: RouteDefinition
): void {
  // Elysia 2 RC keeps the upgrade context on `ws.data.context`; earlier
  // betas exposed `ws.data.elysia.request`. Read both so the validated ctx is
  // found either way.
  const data = (
    ws as {
      data?: { elysia?: UpgradeSource; context?: object };
    }
  ).data;
  const request = data?.elysia?.request;
  const kwiva =
    (data?.context !== undefined ? tryGetKwiva(data.context) : undefined) ??
    (request !== undefined ? upgraded.get(request) : undefined);
  // No validated upgrade ctx means the upgrade pipeline did not run (or was
  // rejected): never open a connection without middleware/hooks.
  if (kwiva === undefined) {
    refuse(ws);
    return;
  }
  const state: ConnState = {
    kwiva,
    inbound: new AsyncQueue<unknown>(),
    cleanups: [],
    closed: false,
  };
  const scoped = kwiva as WsContext;
  scoped.ws = ws;
  scoped.presence = createPresenceHandle((fn) => {
    state.cleanups.push(fn);
  });
  scoped.channel = createChannelHandle({
    getSession: () =>
      (kwiva as unknown as { session?: unknown }).session ?? null,
    onCleanup: (fn) => {
      state.cleanups.push(fn);
    },
  });
  conns.set(connKey(ws), state);
  // The live handler runs under the same ambient scopes as an HTTP handler,
  // including the auth scope the upgrade middleware established.
  const scope = authScopeOf(kwiva);
  const run = (): void => {
    void drive(state, route);
  };
  void provideConfig(kwiva.context.config, () =>
    runWithRequest(kwiva.request, () =>
      runWithContext(appCtx, () =>
        scope === undefined ? run() : runWithAuth(scope, run)
      )
    )
  );
}

/** `message`: decode the client frame and push it into the generator inbox. */
export function handleWsMessage(ws: object, body: unknown): void {
  const state = conns.get(connKey(ws));
  if (state === undefined || state.closed) return;
  state.inbound.push(decodeBody(body));
}

/** `close`: run cleanups, retire the generator, and drop the connection. */
export function handleWsClose(ws: object): void {
  const state = conns.get(connKey(ws));
  if (state === undefined || state.closed) return;
  state.closed = true;
  for (const fn of state.cleanups) {
    try {
      fn();
    } catch {
      // ignore
    }
  }
  state.inbound.close();
  conns.delete(connKey(ws));
  if (state.gen !== undefined) {
    const gen = state.gen;
    void (async () => {
      try {
        const ret = await gen.return(undefined);
        await finish(ret.value);
      } catch {
        // ignore
      }
    })();
  }
}
