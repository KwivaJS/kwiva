// Durable event publication.
//
// `publish` builds the envelope and appends it to the configured outbox store
// inside the caller's transaction. The relay delivers it afterwards. Unlike
// an after-commit callback, the row survives a crash between COMMIT and
// delivery.

import { ValidationError, type ExecutionMetadata } from "@kwiva/core";

import type { KwivaEvent } from "../event/define-event";
import {
  createEventEnvelope,
  type EventEnvelope,
  type EventKind,
} from "../event/envelope";

import type { EventOutboxStore } from "./contracts";
import {
  createMemoryEventOutboxStore,
  outboxRecord,
} from "./memory";

let store: EventOutboxStore = createMemoryEventOutboxStore();

/** Install (or replace) the process default outbox store. */
export function setEventOutboxStore(next: EventOutboxStore): void {
  store = next;
}

/** The process default outbox store. */
export function getEventOutboxStore(): EventOutboxStore {
  return store;
}

/** Restore a fresh memory outbox (tests). */
export function resetEventOutboxStore(): void {
  store = createMemoryEventOutboxStore();
}

export interface PublishOptions {
  readonly store?: EventOutboxStore;
  /** Contract name when the event was declared without one. */
  readonly name?: string;
  /** Override the event's kind (for example force `integration`). */
  readonly kind?: EventKind;
  readonly metadata?: Partial<ExecutionMetadata>;
  readonly now?: () => number;
}

/**
 * Append `event` to the outbox and return its envelope. Call inside the same
 * transaction as the business write so both commit or roll back together.
 * Throws when the event has no contract name.
 */
export async function publish<T extends Record<string, unknown>>(
  event: KwivaEvent<T>,
  data: T,
  options: PublishOptions = {}
): Promise<EventEnvelope<T>> {
  const name = options.name ?? event.name;
  if (name === undefined || name.trim() === "") {
    throw new ValidationError(
      "publish requires a named event: defineEvent({ name }) or options.name"
    );
  }
  const at = (options.now ?? Date.now)();
  const envelope = createEventEnvelope(
    {
      name,
      version: event.version,
      kind: options.kind ?? event.kind,
      ...(event.source === undefined ? {} : { source: event.source }),
      ...(options.metadata === undefined
        ? {}
        : { metadata: options.metadata }),
    },
    data
  );
  await (options.store ?? store).append(outboxRecord(envelope, at));
  return envelope;
}
