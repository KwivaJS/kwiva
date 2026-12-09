// Rate limiting — in-memory fixed-window limiter.
//
// Generic process-local limiter shared by framework packages (MCP tool
// traffic today). `check(key, { max, windowMs })` counts hits per key in a
// fixed window; a shared-store implementation can replace it behind the same
// interface without changing callers.

/** Window configuration. */
export interface RateLimitWindow {
  /** Max hits per window. */
  max: number;
  /** Window length in ms. */
  windowMs: number;
}

/** Clock seam (tests pin time; defaults to `Date.now`). */
export type RateLimitClock = () => number;

/** Outcome of one `check`. */
export interface RateLimitResult {
  ok: boolean;
  /** Hits remaining in the current window (0 when denied). */
  remaining: number;
  /** Epoch ms when the current window resets. */
  resetAt: number;
}

/** Fixed-window limiter interface (memory default below). */
export interface RateLimiter {
  check(key: string, window: RateLimitWindow): RateLimitResult;
  /** Clear a key early (tests, admin unlock). */
  reset(key: string): void;
}

interface Bucket {
  count: number;
  resetAt: number;
}

/** Create an in-process fixed-window limiter. */
export function createRateLimiter(
  clock: RateLimitClock = Date.now
): RateLimiter {
  const buckets = new Map<string, Bucket>();
  const sweep = (now: number): void => {
    for (const [key, bucket] of buckets) {
      if (bucket.resetAt <= now) buckets.delete(key);
    }
  };
  return {
    check(key: string, window: RateLimitWindow): RateLimitResult {
      if (!Number.isInteger(window.max) || window.max < 1) {
        throw new TypeError("rate limit `max` must be an integer >= 1");
      }
      if (!Number.isFinite(window.windowMs) || window.windowMs <= 0) {
        throw new TypeError("rate limit `windowMs` must be > 0");
      }
      const now = clock();
      if (buckets.size > 10_000) sweep(now);
      let bucket = buckets.get(key);
      if (bucket === undefined || bucket.resetAt <= now) {
        bucket = { count: 0, resetAt: now + window.windowMs };
        buckets.set(key, bucket);
      }
      bucket.count += 1;
      const ok = bucket.count <= window.max;
      return {
        ok,
        remaining: ok ? window.max - bucket.count : 0,
        resetAt: bucket.resetAt,
      };
    },
    reset(key: string): void {
      buckets.delete(key);
    },
  };
}

let shared: RateLimiter | undefined;

/** Shared in-process limiter (tests reset keys explicitly; no global reset). */
export function defaultRateLimiter(): RateLimiter {
  if (shared === undefined) shared = createRateLimiter();
  return shared;
}
