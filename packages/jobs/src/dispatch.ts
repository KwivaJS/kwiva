// Dispatch: enqueue, inline, chains, batches (M6, batch 6.1).
//
// - `dispatch(job, input, opts?)` validates input, then enqueues on the
//   default (or given) engine. Returns the record id.
// - `dispatchSync(job, input)` runs one attempt inline (tests/simple flows).
// - `dispatchChain(entries)` runs entries sequentially with per-job retries,
//   short-circuiting on first failure (`catch` callback, no throw).
// - `dispatchBatch({ jobs, then/catch/finally, allowFailures })` runs entries
//   concurrently and fires Laravel-style batch callbacks (no throw; inspect
//   `ok`).
//
// Chains/batches execute inline through the same `executeWithRetry` path the
// worker uses — they are orchestration over attempts, not queued records.
//
// DEFERRED (M8): `dispatchAfterResponse` needs the HTTP lifecycle hook —
// not stubbed here.

import {
  createLogger,
  currentTransactionId,
  onTransactionCommit,
  onTransactionRollback,
  runWithBatch,
} from "@kwiva/core";
import type { Logger } from "@kwiva/core";
import { executeJobOnce, validateJobInput } from "./define-job";
import type { AnyJob, Job } from "./define-job";
import {
  batchProgress,
  cancelBatch,
  createBatchRecord,
  type BatchProgress,
} from "./batches";
import { isBatchCancelled } from "./batch-state";
import { getConnectionPriority, getDefaultEngine } from "./queue";
import type { QueueEngine } from "./queue";
import { BatchCancelledError } from "./middleware";
import { emitJobEvent } from "./job-events";
import { claimUnique, releaseUnique, uniqueOwner } from "./unique";
import { failedJobs, removeFailed } from "./failed";
import { executeWithRetry } from "./worker";
import type { RetryRunOptions } from "./worker";

export interface DispatchOptions {
  /** Override the job's queue for this dispatch. */
  readonly queue?: string;
  /** Delay before the job is due (ms from now). */
  readonly delayMs?: number;
  /** Absolute epoch ms when the job is due (past → immediately due). */
  readonly runAt?: number;
  readonly engine?: QueueEngine;
  readonly now?: () => number;
  /**
   * Enqueue only after the ambient transaction commits (default: the job's
   * `afterCommit` flag). Outside a transaction the job enqueues at once.
   * The returned id is pre-generated and honored on commit; on rollback the
   * dispatch is dropped.
   */
  readonly afterCommit?: boolean;
  /**
   * Drain priority for this dispatch (default: the job's `priority`, then
   * the connection priority, then `0`). Higher runs first.
   */
  readonly priority?: number;
}

/** Swappable dispatch implementation (the `fakeQueue` seam). */
export type DispatchFn = <TInput>(
  job: Job<TInput>,
  input: TInput,
  opts?: DispatchOptions
) => Promise<string>;

async function realDispatch<TInput>(
  job: Job<TInput>,
  input: TInput,
  opts: DispatchOptions = {}
): Promise<string> {
  const validated = await validateJobInput(job, input);
  const clock = opts.now ?? Date.now;
  const at = clock();
  let runAt = at;
  if (opts.delayMs !== undefined) runAt = Math.max(runAt, at + opts.delayMs);
  if (opts.runAt !== undefined) runAt = Math.max(runAt, opts.runAt);
  const engine = opts.engine ?? getDefaultEngine();
  const queue = opts.queue ?? job.queue;
  const priority =
    opts.priority ?? job.priority ?? getConnectionPriority(queue);
  const uniqueKey =
    job.unique === undefined
      ? undefined
      : `job:${queue}:${job.unique.key(validated)}`;
  if (uniqueKey !== undefined) {
    const owner = uniqueOwner(uniqueKey, at);
    if (owner !== undefined && engine.has(owner)) return owner;
    if (owner !== undefined) {
      // Settled within its ttl hold (or claimed by a deferred dispatch):
      // drop the duplicate and report the owning id.
      return owner;
    }
  }
  const afterCommit = opts.afterCommit ?? job.afterCommit;
  if (afterCommit && currentTransactionId() !== undefined) {
    // Deferred: pre-generate the id (honored on commit), pre-claim the
    // unique key so twins dedupe against the future record.
    const id = crypto.randomUUID();
    if (uniqueKey !== undefined) claimUnique(uniqueKey, id);
    const record = {
      job,
      input: validated,
      queue,
      runAt,
      attempts: 0,
      enqueuedAt: at,
      id,
      ...(uniqueKey !== undefined ? { uniqueKey } : {}),
      priority,
    };
    onTransactionCommit(() => {
      engine.enqueue(record);
    });
    if (uniqueKey !== undefined) {
      onTransactionRollback(() => {
        releaseUnique(uniqueKey, id);
      });
    }
    return id;
  }
  const stored = engine.enqueue({
    job,
    input: validated,
    queue,
    runAt,
    attempts: 0,
    enqueuedAt: at,
    ...(uniqueKey !== undefined ? { uniqueKey } : {}),
    priority,
  });
  if (uniqueKey !== undefined) claimUnique(uniqueKey, stored.id);
  return stored.id;
}

let dispatcher: DispatchFn = realDispatch;

/** Enqueue a validated job. Returns the queue record id. */
export function dispatch<TInput>(
  job: Job<TInput>,
  input: TInput,
  opts?: DispatchOptions
): Promise<string> {
  return dispatcher(job, input, opts);
}

/** Swap the dispatch implementation (used by `fakeQueue`). */
export function setDispatcher(fn: DispatchFn): void {
  dispatcher = fn;
}

/** Restore real dispatch (used by `fakeQueue().restore()`). */
export function resetDispatcher(): void {
  dispatcher = realDispatch;
}

// ---------------------------------------------------------------------------
// dispatchSync
// ---------------------------------------------------------------------------

export interface DispatchSyncOptions {
  readonly queue?: string;
  readonly logger?: Logger;
}

/**
 * Run one attempt inline and return the handler result. Validates first,
 * fires `onSuccess`/`onFailure` around the single attempt (no retries —
 * use the worker or chains for retry policies). Throws on failure.
 */
export async function dispatchSync<TInput>(
  job: Job<TInput>,
  input: TInput,
  opts: DispatchSyncOptions = {}
): Promise<unknown> {
  const logger = opts.logger ?? createLogger();
  const queue = opts.queue ?? job.queue;
  const id = crypto.randomUUID();
  const validated = await validateJobInput(job, input);
  const anyJob: AnyJob = job as unknown as AnyJob;
  try {
    await emitJobEvent("processing", { job: anyJob, id, queue, attempt: 1 });
    const result = await executeJobOnce(job, validated, {
      id,
      queue,
      attempt: 1,
      logger,
    });
    await emitJobEvent("processed", {
      job: anyJob,
      id,
      queue,
      attempt: 1,
      result,
    });
    await job.onSuccess?.({
      id,
      queue,
      attempt: 1,
      input: validated,
      logger,
      result,
    });
    return result;
  } catch (err: unknown) {
    await emitJobEvent("failed", {
      job: anyJob,
      id,
      queue,
      attempt: 1,
      error: err,
    });
    await job.onFailure?.({
      id,
      queue,
      attempt: 1,
      input: validated,
      logger,
      error: err,
      attempts: 1,
    });
    throw err;
  }
}

// ---------------------------------------------------------------------------
// Chains
// ---------------------------------------------------------------------------

/** One step of a chain. */
export interface ChainEntry {
  readonly job: AnyJob;
  readonly input: unknown;
}

export interface ChainOptions {
  readonly queue?: string;
  readonly logger?: Logger;
  readonly sleeper?: RetryRunOptions["sleeper"];
  readonly random?: RetryRunOptions["random"];
  /** Called with the failure, entry, and index on short-circuit. */
  readonly catch?: (
    error: unknown,
    entry: ChainEntry,
    index: number
  ) => void | Promise<void>;
}

/** Chain outcome (chains never throw for job failure — inspect `ok`). */
export interface ChainResult {
  readonly ok: boolean;
  /** Results of completed steps (in order, up to the failure). */
  readonly results: unknown[];
  readonly failedIndex?: number;
  readonly error?: unknown;
}

/**
 * Run entries sequentially, each with its own retry policy.
 * Short-circuits on the first failure: calls `catch`, returns `{ ok: false }`.
 */
export async function dispatchChain(
  entries: ReadonlyArray<ChainEntry>,
  opts: ChainOptions = {}
): Promise<ChainResult> {
  const results: unknown[] = [];
  for (let index = 0; index < entries.length; index += 1) {
    const entry = entries[index] as ChainEntry;
    const outcome = await executeWithRetry(entry.job, entry.input, {
      sleeper: opts.sleeper,
      random: opts.random,
      logger: opts.logger,
      queue: opts.queue,
    });
    if (!outcome.ok) {
      await opts.catch?.(outcome.error, entry, index);
      return {
        ok: false,
        results,
        failedIndex: index,
        error: outcome.error,
      };
    }
    results.push(outcome.value);
  }
  return { ok: true, results };
}

// ---------------------------------------------------------------------------
// Batches
// ---------------------------------------------------------------------------

/** One member of a batch. */
export interface BatchEntry {
  readonly job: AnyJob;
  readonly input: unknown;
}

/** Live handle for a running batch (also on the settled `BatchResult`). */
export interface BatchHandle {
  readonly id: string;
  /** Cancel: unstarted members skip, `skipIfBatchCancelled` aborts flight. */
  cancel(): void;
  /** Progress snapshot (undefined once the record is cleared). */
  progress(): BatchProgress | undefined;
}

export interface BatchOptions {
  readonly jobs: ReadonlyArray<BatchEntry>;
  readonly queue?: string;
  readonly logger?: Logger;
  readonly sleeper?: RetryRunOptions["sleeper"];
  readonly random?: RetryRunOptions["random"];
  /**
   * Max parallel members (default: all at once). Lower values let
   * `cancel()` skip members that have not started yet.
   */
  readonly concurrency?: number;
  /**
   * When true, failures are tolerated: `then` still fires and `ok` is true.
   * Default `false` (failures mark the batch failed; `catch` fires).
   */
  readonly allowFailures?: boolean;
  /** Fires when every job succeeded (or failures allowed). */
  readonly then?: (results: unknown[]) => void | Promise<void>;
  /** Fires with all failures when at least one job failed. */
  readonly catch?: (errors: unknown[]) => void | Promise<void>;
  /** Always fires after `then`/`catch`. */
  readonly finally?: () => void | Promise<void>;
}

/** Batch outcome (batches never throw for job failure — inspect `ok`). */
export interface BatchResult {
  readonly ok: boolean;
  /** Per-entry results in input order (`undefined` for failed entries). */
  readonly results: unknown[];
  readonly errors: unknown[];
  /** Members skipped by cancellation. */
  readonly skipped: number;
  /** Live handle (cancel/progress stay usable after settle). */
  readonly handle: BatchHandle;
}

/**
 * Run entries (each with its own retry policy) through a small pool, then
 * fire Laravel-style callbacks: `catch` on any failure, `then` when
 * everything succeeded (or `allowFailures`), `finally` always. Skipped
 * members (cancellation) never fail the batch.
 */
export async function dispatchBatch(batch: BatchOptions): Promise<BatchResult> {
  const record = createBatchRecord(batch.jobs.length);
  const handle: BatchHandle = {
    id: record.id,
    cancel: (): void => {
      cancelBatch(record.id);
    },
    progress: (): BatchProgress | undefined => batchProgress(record.id),
  };
  const results: unknown[] = new Array<unknown>(batch.jobs.length);
  const errors: unknown[] = [];
  const concurrency = Math.max(
    1,
    Math.min(batch.concurrency ?? batch.jobs.length, batch.jobs.length)
  );

  const runMember = async (index: number): Promise<void> => {
    const entry = batch.jobs[index] as BatchEntry;
    if (isBatchCancelled(record.id)) {
      record.skipped += 1;
      results[index] = undefined;
    } else {
      try {
        const outcome = await runWithBatch({ batchId: record.id }, () =>
          executeWithRetry(entry.job, entry.input, {
            sleeper: batch.sleeper,
            random: batch.random,
            logger: batch.logger,
            queue: batch.queue,
          })
        );
        if (outcome.ok) {
          record.completed += 1;
          results[index] = outcome.value;
        } else {
          record.failed += 1;
          errors.push(outcome.error);
          results[index] = undefined;
        }
      } catch (error: unknown) {
        if (error instanceof BatchCancelledError) {
          record.skipped += 1;
          results[index] = undefined;
        } else {
          throw error;
        }
      }
    }
    record.pending -= 1;
  };

  let next = 0;
  const runPool = async (): Promise<void> => {
    for (;;) {
      const index = next;
      next += 1;
      if (index >= batch.jobs.length) return;
      await runMember(index);
    }
  };
  const pool: Array<Promise<void>> = [];
  for (let worker = 0; worker < concurrency; worker += 1) {
    pool.push(runPool());
  }
  await Promise.all(pool);
  try {
    if (errors.length > 0) {
      await batch.catch?.(errors);
      if (batch.allowFailures === true) {
        await batch.then?.(results);
      }
    } else {
      await batch.then?.(results);
    }
    return {
      ok: errors.length === 0 || batch.allowFailures === true,
      results,
      errors,
      skipped: record.skipped,
      handle,
    };
  } finally {
    await batch.finally?.();
  }
}

// ---------------------------------------------------------------------------
// Failed-job retry (Laravel `queue:retry`)
// ---------------------------------------------------------------------------

/** Options for `retryFailed` / `retryAllFailed`. */
export interface RetryFailedOptions {
  readonly engine?: QueueEngine;
  readonly logger?: Logger;
  readonly now?: () => number;
}

/**
 * Re-enqueue one failed record with a fresh attempt budget (queue
 * preserved). Records without a job reference (hand-recorded) cannot retry.
 * Returns the new record id, or null for unknown/unretryable ids.
 */
export async function retryFailed(
  id: string,
  opts: RetryFailedOptions = {}
): Promise<string | null> {
  const failed = failedJobs().find((entry) => entry.id === id);
  if (failed === undefined || failed.job === undefined) return null;
  removeFailed(id);
  // `AnyJob` erases the input to `never` (execution re-validates at
  // runtime); the cast restores dispatchability of the recorded pair.
  const job = failed.job as Job<unknown>;
  return dispatch(job, failed.input, {
    queue: failed.queue,
    ...(opts.engine !== undefined ? { engine: opts.engine } : {}),
    ...(opts.now !== undefined ? { now: opts.now } : {}),
  });
}

/**
 * Re-enqueue every retryable failed record. Returns the new record ids in
 * registry order (oldest first).
 */
export async function retryAllFailed(
  opts: RetryFailedOptions = {}
): Promise<string[]> {
  const ids: string[] = [];
  for (const failed of failedJobs()) {
    const id = await retryFailed(failed.id, opts);
    if (id !== null) ids.push(id);
  }
  return ids;
}
