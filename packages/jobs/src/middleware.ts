// Built-in job middleware — throttle, withoutOverlap,
// skipIfBatchCancelled (M6, B1; Laravel job-middleware equivalents).
//
// Control flow uses errors: `JobReleaseError` re-schedules the attempt after
// `delayMs` WITHOUT consuming a try (bounded by `tries` total releases);
// `BatchCancelledError` propagates through `executeWithRetry` untouched so
// batch runners can mark the member skipped instead of failed.

import { currentBatchId } from "@kwiva/core";

import type { JobExecutionContext, JobMiddleware } from "./define-job";
import { isBatchCancelled } from "./batch-state";

/**
 * Re-schedule this attempt after `delayMs` without consuming a try.
 * Thrown by middleware (throttle/overlap contention); `executeWithRetry`
 * sleeps and reruns the same attempt (bounded by `tries` releases).
 */
export class JobReleaseError extends Error {
  readonly delayMs: number;

  constructor(delayMs: number, message?: string) {
    super(message ?? `job released for ${String(delayMs)}ms`);
    this.name = "JobReleaseError";
    this.delayMs = delayMs;
  }
}

/**
 * Skip this member — the enclosing batch was cancelled. Propagates through
 * `executeWithRetry` (no retry, no failure accounting); batch runners catch
 * it and mark the member skipped.
 */
export class BatchCancelledError extends Error {
  readonly batchId: string;

  constructor(batchId: string) {
    super(`batch ${batchId} was cancelled`);
    this.name = "BatchCancelledError";
    this.batchId = batchId;
  }
}

/** Resolve a static key or a per-execution key function. */
export type JobKeyInput =
  string | ((ctx: JobExecutionContext<unknown>) => string);

function resolveKey(
  key: JobKeyInput,
  ctx: JobExecutionContext<unknown>
): string {
  const resolved = typeof key === "function" ? key(ctx) : key;
  if (resolved === "") {
    throw new TypeError("job middleware key must be a non-empty string");
  }
  return resolved;
}

// ---------------------------------------------------------------------------
// Throttle (fixed-window rate limit)
// ---------------------------------------------------------------------------

/** Options for `throttle`. */
export interface ThrottleOptions {
  /** Max executions per window. */
  max: number;
  /** Window length in ms. */
  windowMs: number;
  /** Release delay on contention (default `windowMs`). */
  releaseMs?: number;
  /** Clock seam (tests pin time). */
  now?: () => number;
}

interface ThrottleBucket {
  count: number;
  resetAt: number;
}

const throttleBuckets = new Map<string, ThrottleBucket>();

/**
 * Rate-limit executions: at most `max` per `windowMs` per key. Over-limit
 * attempts throw `JobReleaseError` (the job reruns after the window).
 * Process-local; a durable driver brings shared counters later.
 */
export function throttle(
  key: JobKeyInput,
  options: ThrottleOptions
): JobMiddleware {
  if (!Number.isInteger(options.max) || options.max < 1) {
    throw new TypeError("throttle `max` must be an integer >= 1");
  }
  if (!Number.isFinite(options.windowMs) || options.windowMs <= 0) {
    throw new TypeError("throttle `windowMs` must be > 0");
  }
  const releaseMs = options.releaseMs ?? options.windowMs;
  const now = options.now ?? Date.now;
  return async (ctx, next) => {
    const name = `throttle:${resolveKey(key, ctx)}`;
    const at = now();
    let bucket = throttleBuckets.get(name);
    if (bucket === undefined || bucket.resetAt <= at) {
      bucket = { count: 0, resetAt: at + options.windowMs };
      throttleBuckets.set(name, bucket);
    }
    bucket.count += 1;
    if (bucket.count > options.max) {
      throw new JobReleaseError(
        releaseMs,
        `throttle "${name}" over limit (${String(options.max)}/${String(options.windowMs)}ms)`
      );
    }
    return next();
  };
}

/** Drop throttle counters (tests). */
export function clearThrottleBuckets(): void {
  throttleBuckets.clear();
}

// ---------------------------------------------------------------------------
// Without overlapping
// ---------------------------------------------------------------------------

/** Options for `withoutOverlap`. */
export interface WithoutOverlapOptions {
  /**
   * Release delay on contention (default 1000ms) — the attempt reruns
   * without consuming a try.
   */
  releaseMs?: number;
  /** Lock safety expiry in ms (default 300_000); always released on settle. */
  ttlMs?: number;
  /** Clock seam (tests pin time). */
  now?: () => number;
}

const overlapLocks = new Map<string, number>();

/**
 * Mutually exclude executions per key (the job-level counterpart of the
 * scheduler's `withoutOverlapping(task)`): while an attempt holds the lock,
 * a contending attempt throws `JobReleaseError` (reruns later, try intact).
 * The lock releases when the attempt settles; `ttlMs` bounds crash-held
 * locks for the memory scope.
 */
export function withoutOverlap(
  key: JobKeyInput,
  options: WithoutOverlapOptions = {}
): JobMiddleware {
  const releaseMs = options.releaseMs ?? 1000;
  const ttlMs = options.ttlMs ?? 300_000;
  if (!Number.isFinite(releaseMs) || releaseMs < 0) {
    throw new TypeError("withoutOverlap `releaseMs` must be >= 0");
  }
  if (!Number.isFinite(ttlMs) || ttlMs <= 0) {
    throw new TypeError("withoutOverlap `ttlMs` must be > 0");
  }
  const now = options.now ?? Date.now;
  return async (ctx, next) => {
    const name = `overlap:${resolveKey(key, ctx)}`;
    const at = now();
    const heldUntil = overlapLocks.get(name);
    if (heldUntil !== undefined && heldUntil > at) {
      throw new JobReleaseError(
        releaseMs,
        `job key "${name}" is already running`
      );
    }
    overlapLocks.set(name, at + ttlMs);
    try {
      return await next();
    } finally {
      if (overlapLocks.get(name) === at + ttlMs) overlapLocks.delete(name);
    }
  };
}

/** Drop overlap locks (tests). */
export function clearOverlapLocks(): void {
  overlapLocks.clear();
}

// ---------------------------------------------------------------------------
// Skip-if-batch-cancelled
// ---------------------------------------------------------------------------

/**
 * Skip this member when its enclosing batch was cancelled: throws
 * `BatchCancelledError` before running the handler. Outside a batch (or a
 * live one) it is a pass-through. Pair with `dispatchBatch` cancellation.
 */
export function skipIfBatchCancelled(): JobMiddleware {
  return async (_ctx, next) => {
    const batchId = currentBatchId();
    if (batchId !== undefined && isBatchCancelled(batchId)) {
      throw new BatchCancelledError(batchId);
    }
    return next();
  };
}
