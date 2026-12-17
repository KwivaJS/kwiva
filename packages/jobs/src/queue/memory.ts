// In-memory queue engine (M6, batch 6.1; lease-based in Wave 4).
//
// Pending map + lease map + terminal failure log. The clock is injectable so
// lease expiry and redelivery are testable without real time. Every method is
// async per the `QueueEngine` contract; the bodies are synchronous, which is
// what makes `lease` atomic within one process.

import type { EngineFailure, QueueEngine, QueuedJobRecord } from "./engine";

export interface MemoryQueueOptions {
  /** Clock for lease/stamp arithmetic (injectable for tests). */
  readonly now?: () => number;
}

/** In-memory engine plus test introspection. */
export interface MemoryQueue extends QueueEngine {
  /** Pending records, leased ones included (introspection for tests). */
  pending(): QueuedJobRecord[];
  /** Terminally failed records (introspection for tests). */
  failures(): EngineFailure[];
}

interface MemoryState {
  readonly clock: () => number;
  readonly pending: Map<string, QueuedJobRecord>;
  readonly leases: Map<string, number>;
  readonly failed: EngineFailure[];
}

function assertPositive(value: number, label: string): void {
  if (!Number.isInteger(value) || value < 1) {
    throw new TypeError(`${label} must be a positive integer`);
  }
}

function createState(clock: () => number): MemoryState {
  return { clock, pending: new Map(), leases: new Map(), failed: [] };
}

/**
 * Expire lapsed leases: the record becomes runnable again and the lost
 * attempt is recorded (a crashed worker's try still counts).
 */
function sweep(state: MemoryState, now: number): void {
  for (const [id, expiresAt] of [...state.leases]) {
    if (expiresAt > now) continue;
    state.leases.delete(id);
    const record = state.pending.get(id);
    if (record === undefined) continue;
    state.pending.set(id, {
      ...record,
      attempts: record.attempts + 1,
      leaseExpiresAt: undefined,
    });
  }
}

function sortRunnable(a: QueuedJobRecord, b: QueuedJobRecord): number {
  return (
    b.priority - a.priority || a.runAt - b.runAt || a.enqueuedAt - b.enqueuedAt
  );
}

/** Write + claim side of the contract (enqueue, due, lease, heartbeat). */
function claimOperations(
  state: MemoryState
): Pick<QueueEngine, "enqueue" | "due" | "lease" | "heartbeat"> {
  return {
    async enqueue(record) {
      const stored: QueuedJobRecord = {
        ...record,
        id: record.id ?? crypto.randomUUID(),
        priority: record.priority ?? 0,
      };
      state.pending.set(stored.id, stored);
      return stored;
    },
    async due(now, queue) {
      sweep(state, now);
      return [...state.pending.values()]
        .filter(
          (record) =>
            record.runAt <= now &&
            !state.leases.has(record.id) &&
            (queue === undefined || record.queue === queue)
        )
        .sort(sortRunnable);
    },
    async lease(queues, limit, leaseMs) {
      assertPositive(limit, "lease limit");
      assertPositive(leaseMs, "lease leaseMs");
      const now = state.clock();
      sweep(state, now);
      const claimed: QueuedJobRecord[] = [];
      const candidates = [...state.pending.values()]
        .filter(
          (record) =>
            record.runAt <= now &&
            !state.leases.has(record.id) &&
            (queues === undefined || queues.includes(record.queue))
        )
        .sort(sortRunnable);
      for (const record of candidates.slice(0, limit)) {
        state.leases.set(record.id, now + leaseMs);
        claimed.push({ ...record, leaseExpiresAt: now + leaseMs });
      }
      return claimed;
    },
    async heartbeat(id, leaseMs) {
      assertPositive(leaseMs, "heartbeat leaseMs");
      const now = state.clock();
      sweep(state, now);
      if (!state.pending.has(id) || !state.leases.has(id)) return false;
      state.leases.set(id, now + leaseMs);
      return true;
    },
  };
}

/** Settlement + introspection side of the contract. */
function settleOperations(
  state: MemoryState
): Pick<QueueEngine, "ack" | "fail" | "size" | "clear" | "has"> {
  return {
    async ack(id) {
      state.pending.delete(id);
      state.leases.delete(id);
    },
    async fail(id, error, options = {}) {
      const record = state.pending.get(id);
      if (record === undefined) return;
      state.leases.delete(id);
      if (options.retryAfterMs !== undefined) {
        const delay = options.retryAfterMs;
        if (!Number.isInteger(delay) || delay < 0) {
          throw new TypeError(
            "fail retryAfterMs must be a non-negative integer"
          );
        }
        state.pending.set(id, {
          ...record,
          attempts: options.attempts ?? record.attempts + 1,
          runAt: state.clock() + delay,
          leaseExpiresAt: undefined,
        });
        return;
      }
      state.pending.delete(id);
      state.failed.push({ record, error, failedAt: state.clock() });
    },
    async size(queue) {
      if (queue === undefined) return state.pending.size;
      let count = 0;
      for (const record of state.pending.values()) {
        if (record.queue === queue) count += 1;
      }
      return count;
    },
    async clear() {
      state.pending.clear();
      state.leases.clear();
      state.failed.length = 0;
    },
    async has(id) {
      return state.pending.has(id);
    },
  };
}

/** Create an isolated in-memory queue engine. */
export function createMemoryQueue(
  options: MemoryQueueOptions = {}
): MemoryQueue {
  const state = createState(options.now ?? (() => Date.now()));
  return {
    ...claimOperations(state),
    ...settleOperations(state),
    pending: () => [...state.pending.values()],
    failures: () => [...state.failed],
  };
}
