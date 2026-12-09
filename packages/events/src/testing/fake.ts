// Event testing fakes (Laravel's `Event::fake` + `assertDispatched`).
//
// `fakeEvents(...events)` shadows `emit`/`emitUntil` on the given events and
// puts the internal bus into fake mode, so both direct emissions and helper
// emissions are recorded instead of delivered. `fakeEvents()` with no events
// fakes all bus emissions. `restoreEvents` resumes delivery and clears the
// record; `fakeFor` scopes faking to one callback.

import type { BusEvent } from "../bus/define-event-bus";
import { getEventBus } from "../bus/install";

/** An event shape sufficient for faking (method positions stay bivariant). */
export interface FakeableEvent {
  emit(data: Record<string, unknown>): Promise<void>;
  emitUntil?(data: Record<string, unknown>): Promise<unknown>;
}

/** One recorded emission. */
export interface RecordedEmission {
  event: FakeableEvent;
  data: Record<string, unknown>;
}

const recorded: RecordedEmission[] = [];

interface Shadow {
  emit: FakeableEvent["emit"];
  emitUntil?: FakeableEvent["emitUntil"];
}

const shadows = new Map<FakeableEvent, Shadow>();

/**
 * Fake the given events: record emissions, skip listeners. Faking is
 * idempotent per event. Restore with `restoreEvents()`.
 */
export function fakeEvents(...events: FakeableEvent[]): void {
  getEventBus().fake(events as unknown as readonly BusEvent[]);
  for (const event of events) {
    if (shadows.has(event)) continue;
    shadows.set(event, { emit: event.emit, emitUntil: event.emitUntil });
    event.emit = async (data: Record<string, unknown>): Promise<void> => {
      recorded.push({ event, data });
    };
    event.emitUntil = async (
      data: Record<string, unknown>
    ): Promise<unknown> => {
      recorded.push({ event, data });
      return undefined;
    };
  }
}

/** Resume delivery on faked events and clear the record. */
export function restoreEvents(): void {
  getEventBus().restore();
  for (const [event, shadow] of shadows) {
    event.emit = shadow.emit;
    if (shadow.emitUntil === undefined) {
      delete event.emitUntil;
    } else {
      event.emitUntil = shadow.emitUntil;
    }
  }
  shadows.clear();
  recorded.length = 0;
}

/** Direct emissions plus helper/bus emissions captured in fake mode. */
function allRecorded(): RecordedEmission[] {
  const fromBus = getEventBus()
    .recorded()
    .map((envelope) => ({
      event: envelope.event as unknown as FakeableEvent,
      data: envelope.payload,
    }));
  return [...recorded, ...fromBus];
}

/** Every recorded emission, oldest first. */
export function emittedEvents(): RecordedEmission[] {
  return allRecorded();
}

function forEvent(event: FakeableEvent): RecordedEmission[] {
  return allRecorded().filter((emission) => emission.event === event);
}

/**
 * Throw unless `event` was emitted with data matching `predicate`
 * (default: any emission).
 */
export function assertEmitted(
  event: FakeableEvent,
  predicate: (data: Record<string, unknown>) => boolean = () => true
): void {
  const match = forEvent(event).some((emission) => predicate(emission.data));
  if (!match) throw new Error("Expected event to have been emitted");
}

/** Throw if `event` was emitted. */
export function assertNotEmitted(event: FakeableEvent): void {
  if (forEvent(event).length > 0) {
    throw new Error("Expected event not to have been emitted");
  }
}

/** Throw if any event was emitted. */
export function assertNothingEmitted(): void {
  if (allRecorded().length > 0) {
    throw new Error("Expected no events to have been emitted");
  }
}

/** Throw unless `event` was emitted exactly `times` times. */
export function assertEmittedTimes(
  event: FakeableEvent,
  times: number,
  predicate: (data: Record<string, unknown>) => boolean = () => true
): void {
  const matches = forEvent(event).filter((emission) =>
    predicate(emission.data)
  );
  if (matches.length !== times) {
    throw new Error(`Expected ${times} emissions, got ${matches.length}`);
  }
}

/** Throw unless a listener named `name` is subscribed to `event`. */
export function assertListening(event: FakeableEvent, name: string): void {
  const registry = event as unknown as {
    listenersOf?: () => readonly string[];
  };
  if (!registry.listenersOf?.().includes(name)) {
    throw new Error(`Expected a "${name}" listener on the event`);
  }
}

/** Clear the emission record without restoring delivery. */
export function resetEvents(): void {
  recorded.length = 0;
  getEventBus().clearRecorded();
}

/** Fake events for one callback, then restore delivery in `finally`. */
export async function fakeFor<T>(
  callback: () => T | Promise<T>,
  ...events: FakeableEvent[]
): Promise<T> {
  fakeEvents(...events);
  try {
    return await callback();
  } finally {
    restoreEvents();
  }
}
