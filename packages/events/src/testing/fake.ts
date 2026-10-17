// Event testing fakes (Laravel's `Event::fake` + `assertDispatched`).
//
// `fakeEvents(...events)` shadows `emit`/`emitUntil` on the given events so
// emissions are recorded instead of delivered (`emitIf`/`emitUnless` route
// through the shadowed `emit`, so gating still applies). `restoreEvents`
// resumes delivery and clears the record. Assertions throw plain errors.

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

/** Every recorded emission, oldest first. */
export function emittedEvents(): RecordedEmission[] {
  return [...recorded];
}

function forEvent(event: FakeableEvent): RecordedEmission[] {
  return recorded.filter((emission) => emission.event === event);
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
  if (recorded.length > 0) {
    throw new Error("Expected no events to have been emitted");
  }
}
