// Built-in job middleware — throttle, withoutOverlap,
// skipIfBatchCancelled (M6, B1; Laravel job-middleware equivalents).

import { currentBatchId } from "@kwivajs/core";

import type { JobExecutionContext, JobMiddleware } from "../job/definition";
import { isBatchCancelled } from "../batch/state";
import { assertIntegerAtLeast, assertPositiveNumber } from "../config/assert";
import { BatchCancelledError, JobReleaseError } from "./errors";
import {
  createMemoryThrottleStore,
  getThrottleStore,
  resetThrottleStore,
  type ThrottleStore,
} from "./throttle-store";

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
  /** Release delay on contention (default: time left in the window). */
  releaseMs?: number;
  /** Clock seam (tests pin time). */
  now?: () => number;
  /** Shared counter (default: the process throttle store). */
  store?: ThrottleStore;
}

/**
 * Rate-limit executions: at most `max` per `windowMs` per key. Over-limit
 * attempts throw `JobReleaseError` (the job reruns after the window).
 * Process-local; a durable driver brings shared counters later.
 */
export function throttle(
  key: JobKeyInput,
  options: ThrottleOptions
): JobMiddleware {
  assertIntegerAtLeast(options.max, 1, "throttle `max`", {
    includeValue: false,
  });
  assertPositiveNumber(options.windowMs, "throttle `windowMs`");
  const now = options.now ?? Date.now;
  const store = options.store ?? getThrottleStore();
  return async (ctx, next) => {
    const name = `throttle:${resolveKey(key, ctx)}`;
    const at = now();
    const { count, resetAt } = await store.hit(name, options.windowMs, at);
    if (count > options.max) {
      const releaseMs = options.releaseMs ?? Math.max(0, resetAt - at);
      throw new JobReleaseError(
        releaseMs,
        `throttle "${name}" over limit (${String(options.max)}/${String(options.windowMs)}ms)`
      );
    }
    return next();
  };
}

/** Drop counters in the process store when it is the memory implementation. */
export function clearThrottleBuckets(): void {
  const active = getThrottleStore() as Partial<{ clear(): void }>;
  if (typeof active.clear === "function") active.clear();
  else resetThrottleStore();
}

/**
 * A fresh memory store. Kept as a named export so tests and apps can isolate
 * counters explicitly instead of relying on the process default.
 */
export function createThrottleStore(): ThrottleStore {
  return createMemoryThrottleStore();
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
  assertPositiveNumber(ttlMs, "withoutOverlap `ttlMs`");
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
