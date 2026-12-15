// SchedulerStore — scheduler state shared by every tick (M6, batch 6.2).
//
// The scheduler claims a task's minute slot before dispatching, records the
// run for the missed-run policy, and holds an overlap lock while a
// `preventOverlapping` run is in flight. The default in-memory store keeps
// that state inside one process; a durable implementation (Postgres, Redis,
// ...) implements the same contract to make the scheduler multi-instance.

/** State contract used by `startScheduler` (implement for multi-instance). */
export interface SchedulerStore {
  /**
   * Atomically claim the right to run `taskId` for minute `slot`
   * (`floor(epochMs / 60_000)`). Resolves `true` only for the first caller,
   * across every process sharing the store.
   */
  claim(taskId: string, slot: number): Promise<boolean>;
  /**
   * Record a started (dispatched) run: `slot` is the claimed minute,
   * `at` the epoch-ms time it was recorded. Feeds observability and the
   * `catch-up-one` missed-run policy.
   */
  markRun(taskId: string, slot: number, at: number): Promise<void>;
  /** Epoch-ms `at` of the last recorded run (`undefined` when none). */
  lastRun(taskId: string): Promise<number | undefined>;
  /** Acquire `key` for `ttlMs`; resolves `false` while another holder owns it. */
  tryLock(key: string, ttlMs: number): Promise<boolean>;
  /** Release `key` (no-op when it is not held). */
  unlock(key: string): Promise<void>;
}

/** In-memory store handle (adds a reset helper for tests). */
export interface MemorySchedulerStore extends SchedulerStore {
  /** Drop all claims, run records and locks. */
  clear(): void;
}

/** Minute slots kept per task for duplicate-claim checks (one day). */
const CLAIM_RETENTION_SLOTS = 24 * 60;

/**
 * Default in-memory `SchedulerStore`.
 *
 * ATOMICITY CAVEAT: the methods settle synchronously inside one JavaScript
 * process, so `claim` and `tryLock` are atomic only for schedulers running in
 * that process. Multiple processes need a durable store built on an atomic
 * backend primitive (for example `INSERT ... ON CONFLICT DO NOTHING` for
 * claims and an advisory lock or lease row for locks).
 */
export function createMemorySchedulerStore(): MemorySchedulerStore {
  const claims = new Map<string, Set<number>>();
  const runs = new Map<string, { slot: number; at: number }>();
  const locks = new Map<string, number>();

  return {
    async claim(taskId, slot) {
      let slots = claims.get(taskId);
      if (slots === undefined) {
        slots = new Set();
        claims.set(taskId, slots);
      }
      for (const past of slots) {
        if (past < slot - CLAIM_RETENTION_SLOTS) slots.delete(past);
      }
      if (slots.has(slot)) return false;
      slots.add(slot);
      return true;
    },

    async markRun(taskId, slot, at) {
      runs.set(taskId, { slot, at });
    },

    async lastRun(taskId) {
      return runs.get(taskId)?.at;
    },

    async tryLock(key, ttlMs) {
      const now = Date.now();
      const expires = locks.get(key);
      if (expires !== undefined && expires > now) return false;
      locks.set(key, now + ttlMs);
      return true;
    },

    async unlock(key) {
      locks.delete(key);
    },

    clear() {
      claims.clear();
      runs.clear();
      locks.clear();
    },
  };
}
