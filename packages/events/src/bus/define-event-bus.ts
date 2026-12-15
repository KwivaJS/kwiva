// createEventBus — first-class event catalog / interception seam (additive).
//
// Each `defineEvent` still owns its private subscriber registry; the bus does
// not replace that delivery path. It adds a catalog (name ↔ event identity),
// bus-scoped subscriptions, an ordered middleware chain on `emit`, and a
// delivery driver. `emit` always delegates to `event.emit`, so listeners
// registered directly on the event, `broadcast*` metadata, `emitUntil`, and
// `queued: true` events keep working unchanged.
//
// Driver semantics mirror `EventsConfig.driver`: `sync` awaits delivery (the
// default), `afterResponse` schedules the whole chain through core's
// `afterResponse` API (the same seam `defineEvent({ queued: true })` uses).
// `queued` in the config is accepted as a legacy alias for `afterResponse`.

import { KwivaError } from "@kwiva/core";

import { getEventsConfig } from "../config";
import type { EventHandler, KwivaEvent } from "../event";
import {
  createEventEnvelope,
  type EventEnvelope,
} from "../event/envelope";

import { shouldDefer, type DeferState } from "./defer";
import {
  defer,
  deliver,
  fake,
  invokePatterns,
  onPattern,
  type DeferTask,
} from "./ops";
import { runAfterCommit, type TransactionHook } from "./transaction";

/** Delivery strategy applied by a bus to each `emit`. */
export type EventBusDriver = "sync" | "afterResponse";

/** A pattern listener receives the catalog name, payload and envelope. */
export type BusPatternHandler = (
  name: string,
  payload: Record<string, unknown>,
  envelope?: EventEnvelope
) => unknown;

/** Heterogeneous event handle used by catalog entries (see `onEvent` casting). */
export type BusEvent = KwivaEvent<Record<string, unknown>>;

/** What flows through the middleware chain for one emission. */
export interface BusEnvelope<
  T extends Record<string, unknown> = Record<string, unknown>,
> extends EventEnvelope<T> {
  /** The event identity (const reference). */
  readonly event: KwivaEvent<T>;
  /** Driver selected for this bus. */
  readonly driver: EventBusDriver;
}

/**
 * Interception hook. Call `next` (optionally with a modified envelope) to
 * continue toward the event's own `emit`; skip `next` to short-circuit.
 */
export type EventBusMiddleware<
  T extends Record<string, unknown> = Record<string, unknown>,
> = (
  envelope: BusEnvelope<T>,
  next: (envelope: BusEnvelope<T>) => Promise<void>
) => void | Promise<void>;

/** One catalog entry, returned by `EventBus.list()`. */
export interface EventBusEntry<
  T extends Record<string, unknown> = Record<string, unknown>,
> {
  readonly name: string;
  readonly event: KwivaEvent<T>;
}

/** Options accepted by `createEventBus`. */
export interface EventBusOptions {
  /**
   * Delivery driver. Defaults to `EventsConfig.driver` (with `queued` as an
   * alias for `afterResponse`) and finally to `sync`.
   */
  readonly driver?: EventBusDriver;
  /** Initial middleware, applied in array order. */
  readonly middleware?: ReadonlyArray<EventBusMiddleware>;
  /**
   * After-commit hook for events declared `afterCommit`. Defaults to the
   * deprecated process-wide hook installed with `setTransactionHook`.
   */
  readonly transactionHook?: TransactionHook;
}

/** A first-class event catalog with subscriptions and an emit pipeline. */
export interface EventBus {
  /** The resolved delivery driver. */
  readonly driver: EventBusDriver;
  /**
   * Add an event to the catalog under `name` (or its existing identity name).
   * Returns the catalog name. Registering the same identity twice is idempotent.
   */
  register<T extends Record<string, unknown>>(
    event: KwivaEvent<T>,
    name?: string
  ): string;
  register<T extends Record<string, unknown>>(
    name: string,
    event: KwivaEvent<T>
  ): string;
  /** Subscribe through the bus; returns a bus-scoped unsubscribe handle. */
  on<T extends Record<string, unknown>>(
    event: KwivaEvent<T> | string,
    handler: EventHandler<T>
  ): () => void;
  /** Run middleware in order, then delegate to the event's own `emit`. */
  emit<T extends Record<string, unknown>>(
    event: KwivaEvent<T> | string,
    payload: T
  ): Promise<void>;
  /** Subscribe to every event whose catalog name matches a `*` pattern. */
  onPattern(pattern: string, handler: BusPatternHandler): () => void;
  /** Buffer emissions until `callback` succeeds; discard them on failure. */
  defer(
    callback: () => unknown | Promise<unknown>,
    names?: readonly string[]
  ): Promise<unknown>;
  /** Record emissions instead of delivering (test isolation). */
  fake(events?: readonly BusEvent[]): void;
  /** Stop faking; recorded emissions remain until `clearRecorded`. */
  restore(): void;
  /** Emissions captured while faked. */
  recorded(): readonly BusEnvelope[];
  /** Clear the recorded emission list. */
  clearRecorded(): void;
  /** Append middleware; returns a handle that removes just that entry. */
  use(middleware: EventBusMiddleware): () => void;
  /** Snapshot of catalog entries in registration order. */
  list(): readonly EventBusEntry[];
  /** The bus-local after-commit hook, when installed. */
  readonly transactionHook: TransactionHook | undefined;
  /** Install (or clear) this bus's after-commit hook; returns a restore handle. */
  installTransactionHook(hook: TransactionHook | undefined): () => void;
  /** Detach every bus subscription and clear the catalog and middleware. */
  dispose(): void;
}

/** Mutable state owned by one bus instance. */
interface BusState {
  readonly driver: EventBusDriver;
  readonly middleware: EventBusMiddleware[];
  readonly entries: Map<string, BusEvent>;
  identities: WeakMap<BusEvent, string>;
  readonly subscriptions: Map<BusEvent, Set<() => void>>;
  readonly patterns: Map<string, Set<BusPatternHandler>>;
  readonly deferState: DeferState<DeferTask>;
  faked: Set<BusEvent> | undefined;
  readonly recorded: BusEnvelope[];
  transactionHook: TransactionHook | undefined;
  disposed: boolean;
  autoName: number;
}

/** Resolve the driver from explicit options, process config, then default. */
function resolveDriver(options: EventBusOptions): EventBusDriver {
  if (options.driver !== undefined) return options.driver;
  const configured = getEventsConfig()?.driver;
  if (configured === "queued" || configured === "afterResponse") {
    return "afterResponse";
  }
  return "sync";
}

/** Compose middleware so index 0 runs first and `terminal` runs last. */
function chain(
  middleware: readonly EventBusMiddleware[],
  terminal: (envelope: BusEnvelope) => Promise<void>
): (envelope: BusEnvelope) => Promise<void> {
  let next = terminal;
  for (let index = middleware.length - 1; index >= 0; index -= 1) {
    const current = middleware[index];
    if (current === undefined) continue;
    const downstream = next;
    next = (envelope) => Promise.resolve(current(envelope, downstream));
  }
  return next;
}

function assertActive(state: BusState): void {
  if (state.disposed) throw new KwivaError("INTERNAL", "Event bus is disposed");
}

/** Insert an event once; return the canonical catalog name. */
function catalog(state: BusState, event: BusEvent, name?: string): string {
  const existing = state.identities.get(event);
  if (existing !== undefined) return existing;
  const catalogName = name ?? event.name ?? `event:${(state.autoName += 1)}`;
  const occupant = state.entries.get(catalogName);
  if (occupant !== undefined && occupant !== event) {
    throw new KwivaError(
      "CONFLICT",
      `Event name "${catalogName}" is already registered by a different event`
    );
  }
  state.entries.set(catalogName, event);
  state.identities = state.identities.set(event, catalogName);
  return catalogName;
}

/** Look up by name, or register an unknown event identity on first use. */
function resolve(state: BusState, ref: BusEvent | string): BusEvent {
  if (typeof ref === "string") {
    const found = state.entries.get(ref);
    if (found === undefined) {
      throw new KwivaError("NOT_FOUND", `Event "${ref}" is not registered`);
    }
    return found;
  }
  catalog(state, ref);
  return ref;
}

function register(
  state: BusState,
  first: BusEvent | string,
  second?: BusEvent | string
): string {
  assertActive(state);
  if (typeof first === "string") {
    if (typeof second !== "object") {
      throw new TypeError("createEventBus.register requires an event");
    }
    return catalog(state, second, first);
  }
  return catalog(state, first, typeof second === "string" ? second : undefined);
}

function on<T extends Record<string, unknown>>(
  state: BusState,
  ref: KwivaEvent<T> | string,
  handler: EventHandler<T>
): () => void {
  assertActive(state);
  const event = resolve(state, ref as BusEvent | string);
  const name = state.identities.get(event) ?? "";
  const off = event.on(
    `bus:${name}`,
    handler as unknown as EventHandler<Record<string, unknown>>
  );
  let attached = state.subscriptions.get(event);
  if (attached === undefined) {
    attached = new Set();
    state.subscriptions.set(event, attached);
  }
  attached.add(off);
  let active = true;
  return () => {
    if (!active) return;
    active = false;
    attached?.delete(off);
    off();
  };
}

async function emit<T extends Record<string, unknown>>(
  state: BusState,
  ref: KwivaEvent<T> | string,
  payload: T
): Promise<void> {
  assertActive(state);
  const event = resolve(state, ref as BusEvent | string);
  const envelope: BusEnvelope = {
    ...createEventEnvelope(
      {
        name: state.identities.get(event) ?? "",
        version: event.version,
        kind: event.kind,
        ...(event.source === undefined ? {} : { source: event.source }),
      },
      payload
    ),
    event,
    driver: state.driver,
  };
  if (
    state.faked !== undefined &&
    (state.faked.size === 0 || state.faked.has(event))
  ) {
    state.recorded.push(envelope);
    return;
  }
  const run = chain(
    [...state.middleware, ...(event.middleware ?? [])],
    async (next) => {
      // Validate before wildcard listeners: they receive raw payloads and
      // must never observe an invalid one. `emit` validates again for
      // direct (non-bus) callers.
      await next.event.validate(next.payload);
      await invokePatterns(state, next.name, next.payload, next);
      await next.event.emit(next.payload, next);
    }
  );
  if (shouldDefer(state.deferState, envelope.name)) {
    state.deferState.deferred.push({ envelope, run });
    return;
  }
  if (
    event.afterCommit &&
    runAfterCommit(
      () => deliver(state, { envelope, run }),
      state.transactionHook
    )
  ) {
    return;
  }
  await deliver(state, { envelope, run });
}

function use(state: BusState, next: EventBusMiddleware): () => void {
  assertActive(state);
  state.middleware.push(next);
  let active = true;
  return () => {
    if (!active) return;
    active = false;
    const index = state.middleware.indexOf(next);
    if (index >= 0) state.middleware.splice(index, 1);
  };
}

function list(state: BusState): readonly EventBusEntry[] {
  return [...state.entries.entries()].map(([name, event]) => ({ name, event }));
}

/** Install (or clear) the bus-local hook; the returned handle restores it. */
function installHook(
  state: BusState,
  hook: TransactionHook | undefined
): () => void {
  assertActive(state);
  const previous = state.transactionHook;
  state.transactionHook = hook;
  return () => {
    state.transactionHook = previous;
  };
}

function dispose(state: BusState): void {
  if (state.disposed) return;
  state.disposed = true;
  for (const handles of state.subscriptions.values()) {
    for (const off of handles) off();
  }
  state.subscriptions.clear();
  for (const handles of state.patterns.values()) handles.clear();
  state.patterns.clear();
  state.deferState.deferred.length = 0;
  state.deferState.deferring = false;
  state.recorded.length = 0;
  state.faked = undefined;
  state.entries.clear();
  state.identities = new WeakMap();
  state.middleware.length = 0;
}

/** Build an empty event bus. */
export function createEventBus(options: EventBusOptions = {}): EventBus {
  const state: BusState = {
    driver: resolveDriver(options),
    middleware: [...(options.middleware ?? [])],
    entries: new Map(),
    identities: new WeakMap(),
    subscriptions: new Map(),
    patterns: new Map(),
    deferState: { deferring: false, deferred: [], names: null },
    faked: undefined,
    recorded: [],
    transactionHook: options.transactionHook,
    disposed: false,
    autoName: 0,
  };
  return {
    driver: state.driver,
    register: ((first: BusEvent | string, second?: BusEvent | string) =>
      register(state, first, second)) as EventBus["register"],
    on: (ref, handler) => on(state, ref, handler),
    onPattern: (pattern, handler) => {
      assertActive(state);
      return onPattern(state, pattern, handler);
    },
    emit: (ref, payload) => emit(state, ref, payload),
    defer: (callback, names) => {
      assertActive(state);
      return defer(state, callback, names);
    },
    fake: (events) => {
      assertActive(state);
      fake(state, events);
    },
    restore: () => {
      state.faked = undefined;
    },
    recorded: () => [...state.recorded],
    clearRecorded: () => {
      state.recorded.length = 0;
    },
    use: (middleware) => use(state, middleware),
    list: () => list(state),
    get transactionHook() {
      return state.transactionHook;
    },
    installTransactionHook: (hook) => installHook(state, hook),
    dispose: () => dispose(state),
  };
}
