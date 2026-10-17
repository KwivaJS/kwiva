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

import { KwivaError, ValidationError } from "@kwiva/core";

/** Handler invoked with the emitted payload (sync or async). */
export type EventHandler<T extends Record<string, unknown>> = (
  data: T
) => unknown;

/** Minimal Standard Schema surface (engine-neutral, no validator import). */
export interface EventPayloadSchema {
  readonly "~standard": {
    readonly version: 1;
    readonly vendor: string;
    validate(value: unknown): unknown;
  };
}

/** A broadcast channel: a public name, or a private/presence marker. */
export type BroadcastChannel =
  string | { private: string } | { presence: string };

/** Options accepted by `defineEvent`. */
export interface EventOptions<T extends Record<string, unknown>> {
  /** Derives the broadcast channel for a payload (e.g. `(e) => `chat.${e.roomId}`). */
  broadcast?: (event: T) => string;
  /** Broadcast channel(s) (Laravel `broadcastOn`; mapped by the http bridge). */
  broadcastOn?: BroadcastChannel | BroadcastChannel[];
  /** Override the broadcast event name (Laravel `broadcastAs`). */
  broadcastAs?: string;
  /** Pick the broadcast payload subset (Laravel `broadcastWith`). */
  broadcastWith?: (data: T) => unknown;
  /** Gate broadcasting per payload (Laravel `broadcastWhen`). */
  broadcastWhen?: (data: T) => boolean | Promise<boolean>;
  /** Declared consumer names (metadata for future outbox/broker dispatch). */
  listeners?: string[];
  /**
   * Accepted with pass-through behavior in M7: delivery stays in-process.
   * The future broker/outbox honors this flag without a signature change.
   */
  queued?: boolean;
  /** Validate payloads on dispatch (throws `ValidationError` before fan-out). */
  schema?: EventPayloadSchema;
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
   * Run handlers in registration order until one resolves non-`undefined`;
   * returns that response (or `undefined` when every handler is void).
   * Aborts on the first error (later handlers do not run).
   */
  emitUntil(data: T): Promise<unknown>;
  /** `emit` when `condition` is true, otherwise a no-op. */
  emitIf(condition: boolean, data: T): Promise<void>;
  /** `emit` when `condition` is false, otherwise a no-op. */
  emitUnless(condition: boolean, data: T): Promise<void>;
  /**
   * Subscribe `handler` under `listener`. Returns an unsubscribe function.
   * The name is a routing label only — `emit` fans out to all subscribers.
   */
  on(listener: string, handler: EventHandler<T>): () => void;
  /** Derive the broadcast channel for `data`, or `undefined` when no `broadcast` is set. */
  channelFor(data: T): string | undefined;
  /** Declarative broadcast channels (mirrors `options.broadcastOn`). */
  readonly broadcastOn?: BroadcastChannel | BroadcastChannel[];
  /** Broadcast event-name override (mirrors `options.broadcastAs`). */
  readonly broadcastAs?: string;
  /** Broadcast payload picker (mirrors `options.broadcastWith`). */
  readonly broadcastWith?: (data: T) => unknown;
  /** Broadcast gate (mirrors `options.broadcastWhen`). */
  readonly broadcastWhen?: (data: T) => boolean | Promise<boolean>;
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

interface StandardIssue {
  message: string;
  path?: unknown[];
}

/** Fold Standard Schema issues into a `fields` record (`a.b` → messages). */
function issuesToFields(
  issues: ReadonlyArray<StandardIssue>
): Record<string, string[]> {
  const fields: Record<string, string[]> = {};
  for (const issue of issues) {
    const key =
      (issue.path ?? [])
        .map((segment) =>
          typeof segment === "object" && segment !== null && "key" in segment
            ? String((segment as { key: PropertyKey }).key)
            : String(segment)
        )
        .join(".") || "_";
    const list = fields[key] ?? [];
    list.push(issue.message);
    fields[key] = list;
  }
  return fields;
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

  function handlers(): EventHandler<T>[] {
    const out: EventHandler<T>[] = [];
    for (const set of subscribers.values()) {
      for (const handler of set) out.push(handler);
    }
    return out;
  }

  function wrapFailure(err: unknown): never {
    if (err instanceof KwivaError) throw err;
    throw new KwivaError("INTERNAL", "Event listener failed", {
      cause: err,
    });
  }

  async function validate(data: T): Promise<void> {
    const schema = options.schema;
    if (schema === undefined) return;
    const result = (await schema["~standard"].validate(data)) as
      | { value: unknown }
      | { issues: Array<{ message: string; path?: unknown[] }> };
    if ("issues" in result) {
      throw new ValidationError("Event payload failed validation", {
        fields: issuesToFields(result.issues),
      });
    }
  }

  const event: KwivaEvent<T> = {
    listeners: declared,
    queued,
    broadcastOn: options.broadcastOn,
    broadcastAs: options.broadcastAs,
    broadcastWith: options.broadcastWith,
    broadcastWhen: options.broadcastWhen,
    async emit(data: T): Promise<void> {
      await validate(data);
      // Deferred invocation normalizes sync throws into rejections, so every
      // handler runs even when an earlier one fails; the first failure still
      // surfaces, wrapped as a typed framework error.
      try {
        await Promise.all(
          handlers().map((handler) =>
            Promise.resolve().then(() => handler(data))
          )
        );
      } catch (err) {
        wrapFailure(err);
      }
    },
    async emitUntil(data: T): Promise<unknown> {
      await validate(data);
      for (const handler of handlers()) {
        let result: unknown;
        try {
          result = await handler(data);
        } catch (err) {
          wrapFailure(err);
        }
        if (result !== undefined) return result;
      }
      return undefined;
    },
    async emitIf(condition: boolean, data: T): Promise<void> {
      if (condition) await event.emit(data);
    },
    async emitUnless(condition: boolean, data: T): Promise<void> {
      if (!condition) await event.emit(data);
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
