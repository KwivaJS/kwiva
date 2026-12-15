// In-memory outbox/inbox stores for tests and single-process use.

import type { EventEnvelope } from "../event/envelope";

import type {
  EventInboxStatus,
  EventInboxStore,
  EventOutboxRecord,
  EventOutboxStore,
} from "./contracts";

interface StoredOutboxRow extends EventOutboxRecord {
  status: "pending" | "delivered" | "dead";
}

export interface MemoryEventOutboxStore extends EventOutboxStore {
  rows(): StoredOutboxRow[];
  clear(): void;
}

/** In-memory outbox (insertion ordered; not durable). */
export function createMemoryEventOutboxStore(): MemoryEventOutboxStore {
  const rows = new Map<string, StoredOutboxRow>();
  return {
    async append(record) {
      if (rows.has(record.id)) return;
      rows.set(record.id, { ...record, status: "pending" });
    },
    async pending(limit, now) {
      return [...rows.values()]
        .filter((row) => row.status === "pending" && row.availableAt <= now)
        .sort((a, b) => a.createdAt - b.createdAt)
        .slice(0, limit);
    },
    async markDelivered(id) {
      const row = rows.get(id);
      if (row !== undefined) rows.set(id, { ...row, status: "delivered" });
    },
    async markRetry(id, attempts, availableAt, error) {
      const row = rows.get(id);
      if (row === undefined) return;
      rows.set(id, {
        ...row,
        attempts,
        availableAt,
        lastError: error,
      });
    },
    async markDead(id, error) {
      const row = rows.get(id);
      if (row === undefined) return;
      rows.set(id, { ...row, status: "dead", lastError: error });
    },
    async size() {
      return [...rows.values()].filter((row) => row.status === "pending")
        .length;
    },
    rows: () => [...rows.values()],
    clear: () => rows.clear(),
  };
}

interface InboxRow {
  status: EventInboxStatus;
  attempts: number;
  error?: string;
  at: number;
}

export interface MemoryEventInboxStore extends EventInboxStore {
  rows(): Array<{ consumer: string; eventId: string } & InboxRow>;
  clear(): void;
}

function inboxKey(consumer: string, eventId: string): string {
  return `${consumer}\u0000${eventId}`;
}

/** In-memory inbox (not durable; single process). */
export function createMemoryEventInboxStore(): MemoryEventInboxStore {
  const rows = new Map<string, InboxRow>();
  return {
    async begin(consumer, eventId, now = Date.now()) {
      const key = inboxKey(consumer, eventId);
      const existing = rows.get(key);
      if (existing !== undefined && existing.status !== "failed") return false;
      rows.set(key, {
        status: "processing",
        attempts: (existing?.attempts ?? 0) + 1,
        at: now,
      });
      return true;
    },
    async complete(consumer, eventId) {
      const key = inboxKey(consumer, eventId);
      const row = rows.get(key);
      if (row !== undefined) rows.set(key, { ...row, status: "processed" });
    },
    async fail(consumer, eventId, error) {
      const key = inboxKey(consumer, eventId);
      const row = rows.get(key);
      if (row !== undefined) rows.set(key, { ...row, status: "failed", error });
    },
    async status(consumer, eventId) {
      return rows.get(inboxKey(consumer, eventId))?.status;
    },
    rows: () =>
      [...rows.entries()].map(([key, row]) => {
        const [consumer = "", eventId = ""] = key.split("\u0000");
        return { consumer, eventId, ...row };
      }),
    clear: () => rows.clear(),
  };
}

/** Convenience: a pending outbox row for `envelope`. */
export function outboxRecord(
  envelope: EventEnvelope,
  now: number
): EventOutboxRecord {
  return {
    id: envelope.id,
    envelope,
    attempts: 0,
    availableAt: now,
    createdAt: now,
  };
}
