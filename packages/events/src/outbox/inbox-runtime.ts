// Process default for the event inbox.
//
// Like the outbox store, this is a seam: the framework installs a durable
// implementation at boot, while the memory default keeps tests and
// single-process apps working. Consumers opt in per listener with
// `defineListener({ idempotency: "event" })`.

import type { EventInboxStore } from "./contracts";
import { createMemoryEventInboxStore } from "./memory";

let store: EventInboxStore = createMemoryEventInboxStore();

/** Install (or replace) the process default inbox store. */
export function setEventInboxStore(next: EventInboxStore): void {
  store = next;
}

/** The process default inbox store. */
export function getEventInboxStore(): EventInboxStore {
  return store;
}

/** Restore a fresh memory inbox (tests). */
export function resetEventInboxStore(): void {
  store = createMemoryEventInboxStore();
}
