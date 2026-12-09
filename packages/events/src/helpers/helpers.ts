// Explicit event helpers (ADR-0023: no globals). Every helper routes through
// the framework-internal bus installed at boot; `emitUntil` calls the event's
// own first-response path because the bus has no halting terminal.

import type {
  BusPatternHandler,
  EventBus,
  EventBusEntry,
} from "../bus/define-event-bus";
import { getEventBus } from "../bus/install";
import type { EventHandler, KwivaEvent } from "../event/define-event";

/** Publish `data` to an event through the installed bus. */
export async function emit<T extends Record<string, unknown>>(
  event: KwivaEvent<T>,
  data: T
): Promise<void> {
  await getEventBus().emit(event, data);
}

/** Publish only when `condition` is true. */
export async function emitIf<T extends Record<string, unknown>>(
  condition: boolean,
  event: KwivaEvent<T>,
  data: T
): Promise<void> {
  if (condition) await emit(event, data);
}

/** Publish only when `condition` is false. */
export async function emitUnless<T extends Record<string, unknown>>(
  condition: boolean,
  event: KwivaEvent<T>,
  data: T
): Promise<void> {
  if (!condition) await emit(event, data);
}

/** Run handlers in order until one resolves a non-undefined response. */
export async function emitUntil<T extends Record<string, unknown>>(
  event: KwivaEvent<T>,
  data: T
): Promise<unknown> {
  return event.emitUntil(data);
}

/** Subscribe a handler to an event or catalog name; returns unsubscribe. */
export function listen<T extends Record<string, unknown>>(
  event: KwivaEvent<T> | string,
  handler: EventHandler<T>
): () => void {
  return getEventBus().on(
    event,
    handler as EventHandler<Record<string, unknown>>
  );
}

/** Subscribe to all catalog names matching a `*` pattern. */
export function listenPattern(
  pattern: string,
  handler: BusPatternHandler
): () => void {
  return getEventBus().onPattern(pattern, handler);
}

/** The installed bus (for advanced middleware/disposal use). */
export function eventBus(): EventBus {
  return getEventBus();
}

/** Buffer emissions until `callback` succeeds. */
export async function defer(
  callback: () => unknown | Promise<unknown>,
  names?: readonly string[]
): Promise<unknown> {
  return getEventBus().defer(callback, names);
}

/** Snapshot of the bus catalog (an `event:list` data source). */
export function eventList(): readonly EventBusEntry[] {
  return getEventBus().list();
}
