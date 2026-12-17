// Throttle store — the shared counter behind `throttle()`.
//
// The memory store is process-local. A durable implementation (for example in
// @kwivajs/jobs-pg-boss) makes the configured limit the effective limit across
// every worker sharing the backend.

/** Fixed-window counter used by the throttle middleware. */
export interface ThrottleStore {
  /**
   * Count one hit for `key` in the current window. Returns the count after
   * this hit and when the window resets (epoch ms).
   */
  hit(
    key: string,
    windowMs: number,
    now: number
  ): Promise<{ count: number; resetAt: number }>;
}

/** In-memory fixed-window counters (single process). */
export interface MemoryThrottleStore extends ThrottleStore {
  clear(): void;
}

/** Create an isolated in-memory throttle store. */
export function createMemoryThrottleStore(): MemoryThrottleStore {
  const buckets = new Map<string, { count: number; resetAt: number }>();
  return {
    async hit(key, windowMs, now) {
      const current = buckets.get(key);
      if (current === undefined || current.resetAt <= now) {
        const fresh = { count: 1, resetAt: now + windowMs };
        buckets.set(key, fresh);
        return { ...fresh };
      }
      const next = { count: current.count + 1, resetAt: current.resetAt };
      buckets.set(key, next);
      return { ...next };
    },
    clear: () => buckets.clear(),
  };
}

let store: ThrottleStore = createMemoryThrottleStore();

/** Install (or replace) the process default throttle store. */
export function setThrottleStore(next: ThrottleStore): void {
  store = next;
}

/** The process default throttle store. */
export function getThrottleStore(): ThrottleStore {
  return store;
}

/** Restore a fresh memory store (tests). */
export function resetThrottleStore(): void {
  store = createMemoryThrottleStore();
}
