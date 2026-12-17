// defineEvent — domain-event factory (docs/framework/07-feature-catalog.md#defineevent).
//
// The `const` declaration IS the event identity: `defineEvent` takes no string
// name argument, and by convention the const name ends with `Event`. Payloads
// are plain generic records (`defineEvent<T extends Record<string, unknown>>`);
// runtime schema validation is out of scope for M7, so there is deliberately no
// @kwivajs/data field-builder dependency (the `(f) => ({...})` sketch in the
// phase doc is future — this signature stays source-compatible with it).
// `queued: true` defers each subscriber to the after-response scope; the
// transactional outbox lives in `@kwivajs/jobs` (`enqueueOutbox`). A
// broker-backed dispatcher will honor the same flag later without changing
// this signature.
//
// Subscriber storage lives in `./subscribers`; fan-out lives in `./dispatch`;
// Standard Schema payload validation reads through `@kwivajs/core`.

import {
  afterResponse,
  KwivaError,
  ValidationError,
  issuesToFields,
  validateStandard,
} from "@kwivajs/core";

import type { EventBusMiddleware } from "../bus/define-event-bus";

import { dispatchAll, dispatchUntil } from "./dispatch";
import type { EventEnvelope, EventKind } from "./envelope";
import {
  createSubscriberRegistry,
  type SubscriberRegistry,
  type SubscribeOptions,
} from "./subscribers";

/** Handler invoked with the payload and, through a bus, its envelope. */
export type EventHandler<T extends Record<string, unknown>> = (
  data: T,
  envelope?: EventEnvelope<T>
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
  /** Defer every subscriber to the after-response scope (fire-and-forget). */
  queued?: boolean;
  /** Validate payloads on dispatch (throws `ValidationError` before fan-out). */
  schema?: EventPayloadSchema;
  /** Bus catalog name (fallback: the discovered const name). Const stays identity. */
  name?: string;
  /** Contract version carried in the envelope (default `1`). */
  version?: number;
  /**
   * Upcasters from an older version to the next one (`{ 1: v1 => v2 }`).
   * Applied in order before handlers see an old envelope.
   */
  upcast?: Readonly<Record<number, (payload: unknown) => unknown>>;
  /** Envelope category (default `'domain'`). */
  kind?: EventKind;
  /** Producing package or app recorded in the envelope. */
  source?: string;
  /** Per-event middleware, run after bus middleware on `bus.emit`. */
  middleware?: ReadonlyArray<EventBusMiddleware>;
  /** Hold delivery until the injected transaction hook reports a commit. */
  afterCommit?: boolean;
}

/** An event declared by `defineEvent` — the const reference is its identity. */
export interface KwivaEvent<T extends Record<string, unknown>> {
  /** Declared consumer names from `options.listeners` (metadata only). */
  readonly listeners: readonly string[];
  /** The `queued` flag (delivery deferred to the after-response scope). */
  readonly queued: boolean;
  /** Bus catalog name, when set explicitly. */
  readonly name: string | undefined;
  /** Contract version carried in the envelope. */
  readonly version: number;
  /** Envelope category. */
  readonly kind: EventKind;
  /** Producing package or app, when declared. */
  readonly source: string | undefined;
  /** Per-event middleware (runs after bus middleware). */
  readonly middleware: ReadonlyArray<EventBusMiddleware> | undefined;
  /** Whether delivery waits for a transaction commit. */
  readonly afterCommit: boolean;
  /**
   * Validate `data` against the declared schema (no-op when none). Called by
   * the bus before pattern listeners so unvalidated payloads never reach
   * wildcard handlers; `emit` validates again for direct callers.
   */
  validate(data: T): Promise<void>;
  /**
   * Publish: in-process fan-out to every handler registered via `on`.
   * A bus passes its envelope so handlers can read identity and metadata.
   */
  emit(data: T, envelope?: EventEnvelope<T>): Promise<void>;
  /**
   * Run handlers in registration order until one resolves non-`undefined`;
   * returns that response (or `undefined` when every handler is void).
   * Aborts on the first error (later handlers do not run).
   */
  emitUntil(data: T, envelope?: EventEnvelope<T>): Promise<unknown>;
  /** `emit` when `condition` is true, otherwise a no-op. */
  emitIf(condition: boolean, data: T): Promise<void>;
  /** `emit` when `condition` is false, otherwise a no-op. */
  emitUnless(condition: boolean, data: T): Promise<void>;
  /**
   * Subscribe `handler` under `listener`. Returns an unsubscribe function.
   * The name is a routing label only — `emit` fans out to all subscribers.
   * `priority` orders delivery (highest first); `once` removes after one call.
   */
  on(
    listener: string,
    handler: EventHandler<T>,
    options?: SubscribeOptions
  ): () => void;
  /** Emit each payload in array order. */
  emitMany(data: readonly T[]): Promise<void>;
  /** Whether any handler is subscribed. */
  hasListeners(): boolean;
  /** Routing names currently subscribed. */
  listenersOf(): readonly string[];
  /** Remove every subscription. */
  forget(): void;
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

/** `src/config/events.ts` section type (ADR-0013). */
export interface EventsConfig {
  /**
   * Delivery driver (`sync` awaits; `afterResponse` defers). `queued` is an
   * accepted alias for `afterResponse`.
   */
  driver?: "sync" | "queued" | "afterResponse";
  /** Prefix applied to derived broadcast channels. */
  prefix?: string;
  /** Extra listener folders (relative to the app root; `*` is allowed). */
  discover?: string | ReadonlyArray<string>;
  /** Bus-wide middleware, applied in array order to every `bus.emit`. */
  bus?: { readonly middleware?: ReadonlyArray<EventBusMiddleware> };
}

/** Schema validation derived from the event's optional contract. */
function createValidator<T extends Record<string, unknown>>(
  schema: EventPayloadSchema | undefined
): (data: T) => Promise<void> {
  return async (data) => {
    if (schema === undefined) return;
    const result = await validateStandard(schema, data);
    if ("issues" in result) {
      throw new ValidationError("Event payload failed validation", {
        fields: issuesToFields(result.issues),
      });
    }
  };
}

/**
 * Bring an envelope up to the current contract version. The envelope's payload
 * is authoritative when one is supplied; a newer-than-supported version or a
 * missing upcaster fails closed.
 */
function normalizeEnvelope<T extends Record<string, unknown>>(
  data: T,
  envelope: EventEnvelope<T> | undefined,
  currentVersion: number,
  upcast: Readonly<Record<number, (payload: unknown) => unknown>> | undefined
): { data: T; envelope?: EventEnvelope<T> } {
  if (envelope === undefined || envelope.version === currentVersion) {
    return envelope === undefined ? { data } : { data, envelope };
  }
  if (envelope.version > currentVersion) {
    throw new KwivaError(
      "VALIDATION",
      `Event "${envelope.name}" version ${String(envelope.version)} is newer than supported ${String(currentVersion)}`
    );
  }
  let payload: unknown = envelope.payload;
  let version = envelope.version;
  while (version < currentVersion) {
    const step = upcast?.[version];
    if (step === undefined) {
      throw new KwivaError(
        "VALIDATION",
        `No upcaster for "${envelope.name}" version ${String(version)} → ${String(version + 1)}`
      );
    }
    payload = step(payload);
    version += 1;
  }
  return {
    data: payload as T,
    envelope: Object.freeze({ ...envelope, version, payload: payload as T }),
  };
}

/** Subscription surface (kept out of `defineEvent` for the size budget). */
function subscriptionOps<T extends Record<string, unknown>>(
  registry: SubscriberRegistry<T>,
  queued: boolean
): Pick<KwivaEvent<T>, "on" | "hasListeners" | "listenersOf" | "forget"> {
  return {
    on(listener, handler, subscribe) {
      if (!queued) return registry.add(listener, handler, subscribe);
      return registry.add(
        listener,
        (data) => {
          afterResponse(async () => {
            await handler(data);
          });
          return undefined;
        },
        subscribe
      );
    },
    hasListeners: () => registry.hasListeners(),
    listenersOf: () => registry.names(),
    forget: () => registry.clear(),
  };
}

/** Declare a domain event. The const name (ending in `Event`) is its identity. */
export function defineEvent<T extends Record<string, unknown>>(
  options: EventOptions<T> = {}
): KwivaEvent<T> {
  const registry = createSubscriberRegistry<T>();
  const queued = options.queued ?? false;
  const currentVersion = options.version ?? 1;
  const validate = createValidator<T>(options.schema);

  const event: KwivaEvent<T> = {
    listeners: options.listeners ?? [],
    queued,
    name: options.name,
    version: currentVersion,
    kind: options.kind ?? "domain",
    source: options.source,
    middleware: options.middleware,
    afterCommit: options.afterCommit ?? false,
    broadcastOn: options.broadcastOn,
    broadcastAs: options.broadcastAs,
    broadcastWith: options.broadcastWith,
    broadcastWhen: options.broadcastWhen,
    validate,
    async emit(data: T, envelope?: EventEnvelope<T>): Promise<void> {
      const normalized = normalizeEnvelope(
        data,
        envelope,
        currentVersion,
        options.upcast
      );
      await validate(normalized.data);
      await dispatchAll(
        registry.handlers(),
        normalized.data,
        normalized.envelope
      );
    },
    async emitUntil(data: T, envelope?: EventEnvelope<T>): Promise<unknown> {
      const normalized = normalizeEnvelope(
        data,
        envelope,
        currentVersion,
        options.upcast
      );
      await validate(normalized.data);
      return dispatchUntil(
        registry.handlers(),
        normalized.data,
        normalized.envelope
      );
    },
    async emitIf(condition: boolean, data: T): Promise<void> {
      if (condition) await event.emit(data);
    },
    async emitUnless(condition: boolean, data: T): Promise<void> {
      if (!condition) await event.emit(data);
    },
    async emitMany(data: readonly T[]): Promise<void> {
      for (const item of data) await event.emit(item);
    },
    ...subscriptionOps(registry, queued),
    channelFor: (data) => options.broadcast?.(data),
  };
  return event;
}
