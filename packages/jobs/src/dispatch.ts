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

import { createLogger } from "@kwiva/core";
import type { Logger } from "@kwiva/core";
import { executeJobOnce, validateJobInput } from "./define-job";
import type { AnyJob, Job } from "./define-job";
import { getDefaultEngine } from "./queue";
import type { QueueEngine } from "./queue";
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
  return engine.enqueue({
    job,
    input: validated,
    queue: opts.queue ?? job.queue,
    runAt,
    attempts: 0,
    enqueuedAt: at,
  }).id;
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
  try {
    const result = await executeJobOnce(job, validated, {
      id,
      queue,
      attempt: 1,
      logger,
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

export interface BatchOptions {
  readonly jobs: ReadonlyArray<BatchEntry>;
  readonly queue?: string;
  readonly logger?: Logger;
  readonly sleeper?: RetryRunOptions["sleeper"];
  readonly random?: RetryRunOptions["random"];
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
}

/**
 * Run entries concurrently (each with its own retry policy), then fire
 * Laravel-style callbacks: `catch` on any failure, `then` when everything
 * succeeded (or `allowFailures`), `finally` always.
 */
export async function dispatchBatch(batch: BatchOptions): Promise<BatchResult> {
  const outcomes = await Promise.all(
    batch.jobs.map((entry) =>
      executeWithRetry(entry.job, entry.input, {
        sleeper: batch.sleeper,
        random: batch.random,
        logger: batch.logger,
        queue: batch.queue,
      })
    )
  );
  const results: unknown[] = outcomes.map((outcome) =>
    outcome.ok ? outcome.value : undefined
  );
  const errors: unknown[] = outcomes
    .filter((outcome) => !outcome.ok)
    .map((outcome) => (outcome.ok ? undefined : outcome.error));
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
    };
  } finally {
    await batch.finally?.();
  }
}
