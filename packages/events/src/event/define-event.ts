// defineEvent — domain-event factory (docs/framework/07-feature-catalog.md#defineevent).
//
// The `const` declaration IS the event identity: `defineEvent` takes no string
// name argument, and by convention the const name ends with `Event`. Payloads
// are plain generic records (`defineEvent<T extends Record<string, unknown>>`);
// runtime schema validation is out of scope for M7, so there is deliberately no
// @kwiva/data field-builder dependency (the `(f) => ({...})` sketch in the
// phase doc is future — this signature stays source-compatible with it).
// `queued: true` and transactional outbox are accepted options with planned
// (currently pass-through) behavior: `emit` always delivers in-process to
// subscribed listeners. A broker-backed dispatcher will honor them later
// without changing this signature.

import { KwivaError } from "@kwiva/core";

/** Handler invoked with the emitted payload (sync or async). */
export type EventHandler<T extends Record<string, unknown>> = (
  data: T
) => void | Promise<void>;

/** Options accepted by `defineEvent`. */
export interface EventOptions<T extends Record<string, unknown>> {
  /** Derives the broadcast channel for a payload (e.g. `(e) => `chat.${e.roomId}`). */
  broadcast?: (event: T) => string;
  /** Declared consumer names (metadata for future outbox/broker dispatch). */
  listeners?: string[];
  /**
   * Accepted with pass-through behavior in M7: delivery stays in-process.
   * The future broker/outbox honors this flag without a signature change.
   */
  queued?: boolean;
}

/** An event declared by `defineEvent` — the const reference is its identity. */
export interface KwivaEvent<T extends Record<string, unknown>> {
  /** Declared consumer names from `options.listeners` (metadata only). */
  readonly listeners: readonly string[];
  /** The `queued` flag (pass-through in M7 — see `EventOptions.queued`). */
  readonly queued: boolean;
  /** Publish: in-process fan-out to every handler registered via `on`. */
  emit(data: T): Promise<void>;
  /**
   * Subscribe `handler` under `listener`. Returns an unsubscribe function.
   * The name is a routing label only — `emit` fans out to all subscribers.
   */
  on(listener: string, handler: EventHandler<T>): () => void;
  /** Derive the broadcast channel for `data`, or `undefined` when no `broadcast` is set. */
  channelFor(data: T): string | undefined;
}

/**
 * Future `src/config/events.ts` section type (ADR-0013). Not wired into
 * `loadConfig` in M7 — the events dispatcher that reads it ships later.
 */
export interface EventsConfig {
  /** Delivery driver (`sync` is the M7 behavior for every event). */
  driver?: "sync" | "queued";
  /** Prefix applied to derived broadcast channels by the future dispatcher. */
  prefix?: string;
}

/** Declare a domain event. The const name (ending in `Event`) is its identity. */
export function defineEvent<T extends Record<string, unknown>>(
  options: EventOptions<T> = {}
): KwivaEvent<T> {
  const declared: readonly string[] = options.listeners ?? [];
  const queued: boolean = options.queued ?? false;
  // Per-event subscriber registry: listener name → handlers. Kept on the
  // closure (not a module global) so each const identity owns its delivery.
  const subscribers = new Map<string, Set<EventHandler<T>>>();

  const event: KwivaEvent<T> = {
    listeners: declared,
    queued,
    async emit(data: T): Promise<void> {
      const handlers: Array<EventHandler<T>> = [];
      for (const set of subscribers.values()) {
        for (const handler of set) handlers.push(handler);
      }
      // Deferred invocation normalizes sync throws into rejections, so every
      // handler runs even when an earlier one fails; the first failure still
      // surfaces, wrapped as a typed framework error.
      try {
        await Promise.all(
          handlers.map((handler) => Promise.resolve().then(() => handler(data)))
        );
      } catch (err) {
        if (err instanceof KwivaError) throw err;
        throw new KwivaError("INTERNAL", "Event listener failed", {
          cause: err,
        });
      }
    },
    on(listener: string, handler: EventHandler<T>): () => void {
      let set = subscribers.get(listener);
      if (set === undefined) {
        set = new Set();
        subscribers.set(listener, set);
      }
      set.add(handler);
      return () => {
        set.delete(handler);
        if (set.size === 0) subscribers.delete(listener);
      };
    },
    channelFor(data: T): string | undefined {
      return options.broadcast?.(data);
    },
  };
  return event;
}
