// Internal event bus installation and convention-based unit mounting.
// App code never creates a bus: the host runtime installs one from config and
// mounts the units discovered by `defineApp`.

import { discoverPaths, type AppContext, type UnitRegistry } from "@kwiva/core";

import { getEventsConfig } from "../config";
import type { KwivaEvent } from "../event";

import {
  createEventBus,
  type BusEvent,
  type EventBus,
} from "./define-event-bus";

let installed: EventBus | undefined;
// Cleanup handles returned by `attach()` at mount time. They detach the
// listener's own event subscriptions (which the bus cannot see), so they must
// run before a new bus replaces the old one.
let mountCleanups: Array<() => void> = [];

function runMountCleanups(): void {
  const cleanups = mountCleanups;
  mountCleanups = [];
  for (const cleanup of cleanups) cleanup();
}

/** A unit that the framework can attach to the bus at boot. */
export interface MountableListener {
  attach(
    bus: EventBus,
    mount: { readonly ctx: AppContext; readonly name: string }
  ): void | (() => void);
}

/** Build (or rebuild) the process-wide bus from the `events` config section. */
export function installEventBus(): EventBus {
  disposeEventBus();
  const config = getEventsConfig();
  const driver = config?.driver === "queued" ? "afterResponse" : config?.driver;
  installed = createEventBus({
    driver,
    middleware: config?.bus?.middleware,
  });
  return installed;
}

/** The installed bus; lazily created from config when no host installed one. */
export function getEventBus(): EventBus {
  return installed ?? installEventBus();
}

/** Detach and clear the installed bus. */
export function disposeEventBus(): void {
  runMountCleanups();
  installed?.dispose();
  installed = undefined;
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

/** Register discovered events and attach discovered listeners to the bus. */
export async function mountEventUnits(
  registry: UnitRegistry,
  ctx: AppContext,
  root: string
): Promise<void> {
  const bus = getEventBus();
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

  for (const unit of events) {
    if (isEvent(unit.unit)) {
      bus.register(unit.unit, unit.unit.name ?? unit.name);
    }
  }
  for (const unit of listeners) {
    if (isMountable(unit.unit)) {
      const cleanup = unit.unit.attach(bus, { ctx, name: unit.name });
      if (typeof cleanup === "function") mountCleanups.push(cleanup);
    }
  }
}
