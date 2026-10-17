// Queue engine seam + in-memory implementation (M6, batch 6.1).
//
// `QueueEngine` is the pluggable contract (memory now; Redis etc. later).
// Records hold the job OBJECT reference — no serialization keys needed at
// this scope. Delayed jobs carry `runAt`; `due(now)` skips the future.

import type { AnyJob } from "./define-job";

/** A job waiting for (or under) execution. `attempts` counts past tries. */
export interface QueuedJobRecord {
  readonly id: string;
  readonly job: AnyJob;
  readonly input: unknown;
  readonly queue: string;
  /** Epoch ms when the job becomes runnable. */
  readonly runAt: number;
  readonly attempts: number;
  readonly enqueuedAt: number;
  /** Unique-job dedupe key (when the job declares `unique`). */
  readonly uniqueKey?: string;
  /** Drain priority (higher runs first; default `0`). */
  readonly priority: number;
}

/** Shape accepted by `enqueue` (the engine stamps the id). */
export interface NewJobRecord {
  readonly job: AnyJob;
  readonly input: unknown;
  readonly queue: string;
  readonly runAt: number;
  readonly attempts: number;
  readonly enqueuedAt: number;
  /**
   * Pre-generated id (deferred afterCommit dispatch): honored when present,
   * stamped otherwise.
   */
  readonly id?: string;
  readonly uniqueKey?: string;
  readonly priority?: number;
}

/** Pluggable queue contract. Implementations must be safe for one process. */
export interface QueueEngine {
  /** Store a record, returning it with its stamped id. */
  enqueue(record: NewJobRecord): QueuedJobRecord;
  /** Records runnable at `now` (runAt <= now), priority-first then oldest. */
  due(now: number, queue?: string): QueuedJobRecord[];
  /** Drop a record after successful execution. */
  ack(id: string): void;
  /** Drop a record after terminal failure (engine keeps the error). */
  fail(id: string, error: unknown): void;
  /** True while the record is still pending (unique-key liveness). */
  has(id: string): boolean;
  /** Pending count, optionally scoped to one named queue. */
  size(queue?: string): number;
}

/** A terminally failed record kept by the memory engine. */
export interface EngineFailure {
  readonly record: QueuedJobRecord;
  readonly error: unknown;
  readonly failedAt: number;
}

export interface MemoryQueueOptions {
  /** Clock for `enqueuedAt`/`failedAt` stamps (injectable for tests). */
  readonly now?: () => number;
}

/** In-memory engine: pending map + failure list + test introspection. */
export interface MemoryQueue extends QueueEngine {
  /** Pending records (introspection for tests). */
  pending(): QueuedJobRecord[];
  /** Terminally failed records (introspection for tests). */
  failures(): EngineFailure[];
  /** Drop everything (tests). */
  clear(): void;
}

/** Create an isolated in-memory queue engine. */
export function createMemoryQueue(
  options: MemoryQueueOptions = {}
): MemoryQueue {
  const clock = options.now ?? (() => Date.now());
  const pending = new Map<string, QueuedJobRecord>();
  const failed: EngineFailure[] = [];

  return {
    enqueue(record: NewJobRecord): QueuedJobRecord {
      const stored: QueuedJobRecord = {
        ...record,
        id: record.id ?? crypto.randomUUID(),
        priority: record.priority ?? 0,
      };
      pending.set(stored.id, stored);
      return stored;
    },
    due(now: number, queue?: string): QueuedJobRecord[] {
      return [...pending.values()]
        .filter(
          (record) =>
            record.runAt <= now &&
            (queue === undefined || record.queue === queue)
        )
        .sort(
          (a, b) =>
            b.priority - a.priority ||
            a.runAt - b.runAt ||
            a.enqueuedAt - b.enqueuedAt
        );
    },
    ack(id: string): void {
      pending.delete(id);
    },
    fail(id: string, error: unknown): void {
      const record = pending.get(id);
      if (record === undefined) return;
      pending.delete(id);
      failed.push({ record, error, failedAt: clock() });
    },
    has(id: string): boolean {
      return pending.has(id);
    },
    size(queue?: string): number {
      if (queue === undefined) return pending.size;
      let count = 0;
      for (const record of pending.values()) {
        if (record.queue === queue) count += 1;
      }
      return count;
    },
    pending(): QueuedJobRecord[] {
      return [...pending.values()];
    },
    failures(): EngineFailure[] {
      return [...failed];
    },
    clear(): void {
      pending.clear();
      failed.length = 0;
    },
  };
}

// ---------------------------------------------------------------------------
// Default engine (app wiring)
// ---------------------------------------------------------------------------

let defaultEngine: QueueEngine = createMemoryQueue();

/** The engine `dispatch` and workers use when none is passed explicitly. */
export function getDefaultEngine(): QueueEngine {
  return defaultEngine;
}

/** Swap the default engine (boot/tests). */
export function setDefaultEngine(engine: QueueEngine): void {
  defaultEngine = engine;
}

/** Restore a fresh memory engine (tests). */
export function resetDefaultEngine(): void {
  defaultEngine = createMemoryQueue();
}

// ---------------------------------------------------------------------------
// Connection priorities (JobsConfig.connections → per-queue drain priority)
// ---------------------------------------------------------------------------

let connectionPriorities: Record<string, number> = {};

/**
 * Set per-queue drain priorities (boot wires `JobsConfig.connections` here).
 * `dispatch` falls back to these when neither the call nor the job sets a
 * priority; `due()` drains higher priorities first.
 */
export function setConnectionPriorities(map: Record<string, number>): void {
  connectionPriorities = { ...map };
}

/** Drain priority for `queue` (default `0`). */
export function getConnectionPriority(queue: string): number {
  return connectionPriorities[queue] ?? 0;
}

/** Reset connection priorities (tests). */
export function resetConnectionPriorities(): void {
  connectionPriorities = {};
}
