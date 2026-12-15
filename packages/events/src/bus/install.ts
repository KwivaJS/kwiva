// Event bus installation and convention-based unit mounting.
//
// The runtime is instance-scoped: an app builds one with
// `createEventsRuntime()`, optionally installs it as the ambient bus used by
// the helper surface, and disposes it at shutdown. The process-wide
// `installEventBus`/`getEventBus`/`disposeEventBus` accessors remain as a
// deprecated default for compatibility with existing hosts.

import {
  discoverPaths,
  KwivaError,
  type AppContext,
  type UnitRegistry,
} from "@kwiva/core";

import { getEventsConfig } from "../config";
import type { KwivaEvent } from "../event";
import type { ListenerQueue } from "../listener/queue-driver";

import {
  createEventBus,
  type BusEvent,
  type EventBus,
  type EventBusOptions,
} from "./define-event-bus";

/** Options for an app-owned events runtime (same as `createEventBus`). */
export type EventsRuntimeOptions = EventBusOptions;

/** A disposable owner of one event bus instance. */
export interface EventsRuntime {
  /** The bus owned by this runtime. */
  readonly bus: EventBus;
  /** Make this runtime's bus the ambient bus used by the helpers. */
  install(): void;
  /** Detach mounts, dispose the bus, and restore the previous ambient bus. */
  dispose(): void;
}

/** A unit that the framework can attach to the bus at boot. */
export interface MountableListener {
  attach(
    bus: EventBus,
    mount: { readonly ctx: AppContext; readonly name: string }
  ): void | (() => void);
}

let ambient: EventsRuntime | undefined;

/**
 * A listener mounted on a bus, in a form the durable bridge can run. The
 * payload is erased; the listener validates it as it always did.
 */
export interface MountedListener {
  readonly name: string;
  readonly queue: ListenerQueue | undefined;
  run(
    data: Record<string, unknown>,
    overrides?: { readonly source?: string; readonly envelope?: unknown }
  ): Promise<void>;
}

interface MountedListenerLike {
  readonly name?: unknown;
  readonly queue?: unknown;
  run?: unknown;
}

function isMountedListener(value: unknown): value is MountedListener {
  if (typeof value !== "object" || value === null) return false;
  const candidate = value as MountedListenerLike;
  return (
    typeof candidate.name === "string" &&
    typeof candidate.run === "function"
  );
}

const mountedByBus = new WeakMap<EventBus, Map<string, MountedListener>>();

function mountedFor(bus: EventBus): Map<string, MountedListener> {
  let mounted = mountedByBus.get(bus);
  if (mounted === undefined) {
    mounted = new Map();
    mountedByBus.set(bus, mounted);
  }
  return mounted;
}

/** Register a mounted listener under its unit name (duplicates throw). */
export function registerMountedListener(
  bus: EventBus,
  listener: MountedListener
): void {
  const mounted = mountedFor(bus);
  if (mounted.has(listener.name)) {
    throw new KwivaError(
      "CONFLICT",
      `listener name "${listener.name}" is already mounted`
    );
  }
  mounted.set(listener.name, listener);
}

/** Resolve one mounted listener by name. */
export function getMountedListener(
  bus: EventBus,
  name: string
): MountedListener | undefined {
  return mountedByBus.get(bus)?.get(name);
}

/** Every mounted listener on `bus`, in mount order. */
export function listMountedListeners(bus: EventBus): MountedListener[] {
  return [...(mountedByBus.get(bus)?.values() ?? [])];
}

// Cleanup handles returned by `attach()` at mount time. They detach the
// listener's own event subscriptions (which the bus cannot see), so they must
// run before a bus is disposed.
const mountCleanups = new WeakMap<EventBus, Array<() => void>>();

function cleanupsFor(bus: EventBus): Array<() => void> {
  let cleanups = mountCleanups.get(bus);
  if (cleanups === undefined) {
    cleanups = [];
    mountCleanups.set(bus, cleanups);
  }
  return cleanups;
}

function runMountCleanups(bus: EventBus): void {
  const cleanups = mountCleanups.get(bus);
  if (cleanups === undefined) return;
  mountCleanups.delete(bus);
  for (const cleanup of cleanups) cleanup();
}

/** Build an app-owned events runtime around one isolated bus instance. */
export function createEventsRuntime(
  options: EventsRuntimeOptions = {}
): EventsRuntime {
  const bus = createEventBus(options);
  let installed = false;
  let previous: EventsRuntime | undefined;
  const runtime: EventsRuntime = {
    bus,
    install(): void {
      if (installed) return;
      previous = ambient;
      ambient = runtime;
      installed = true;
    },
    dispose(): void {
      runMountCleanups(bus);
      mountedByBus.delete(bus);
      bus.dispose();
      if (installed && ambient === runtime) ambient = previous;
      installed = false;
      previous = undefined;
    },
  };
  return runtime;
}

/**
 * Build (or rebuild) the process-wide bus from the `events` config section.
 * @deprecated Create an `EventsRuntime` in the app instead.
 */
export function installEventBus(): EventBus {
  disposeEventBus();
  const config = getEventsConfig();
  const driver = config?.driver === "queued" ? "afterResponse" : config?.driver;
  const runtime = createEventsRuntime({
    driver,
    middleware: config?.bus?.middleware,
  });
  runtime.install();
  return runtime.bus;
}

/**
 * The installed bus; lazily created from config when no host installed one.
 * @deprecated Read the bus from the app's `EventsRuntime` instead.
 */
export function getEventBus(): EventBus {
  return ambient?.bus ?? installEventBus();
}

/**
 * Detach and clear the installed bus.
 * @deprecated Dispose the app's `EventsRuntime` instead.
 */
export function disposeEventBus(): void {
  // Dispose the whole ambient stack (a runtime restores its predecessor).
  while (ambient !== undefined) ambient.dispose();
}

function isEvent(value: unknown): value is BusEvent {
  return (
    typeof value === "object" &&
    value !== null &&
    typeof (value as KwivaEvent<Record<string, unknown>>).emit === "function"
  );
}

function isMountable(value: unknown): value is MountableListener {
  return (
    typeof value === "object" &&
    value !== null &&
    typeof (value as MountableListener).attach === "function"
  );
}

/**
 * Register discovered events and attach discovered listeners to `bus`
 * (default: the deprecated ambient bus).
 */
export async function mountEventUnits(
  registry: UnitRegistry,
  ctx: AppContext,
  root: string,
  bus: EventBus = getEventBus()
): Promise<void> {
  const discover = getEventsConfig()?.discover;
  const paths =
    discover === undefined
      ? []
      : typeof discover === "string"
        ? [discover]
        : discover;
  const extra = paths.length > 0 ? await discoverPaths(root, paths) : [];
  const events = [...registry.events, ...extra];
  const listeners = [...registry.listeners, ...extra];
  const cleanups = cleanupsFor(bus);

  for (const unit of events) {
    if (isEvent(unit.unit)) {
      bus.register(unit.unit, unit.unit.name ?? unit.name);
    }
  }
  for (const unit of listeners) {
    if (isMountable(unit.unit)) {
      const cleanup = unit.unit.attach(bus, { ctx, name: unit.name });
      if (typeof cleanup === "function") cleanups.push(cleanup);
      if (isMountedListener(unit.unit)) {
        registerMountedListener(bus, unit.unit);
      }
    }
  }
}
