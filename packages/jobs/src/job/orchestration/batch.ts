// dispatchBatch — concurrent job orchestration (M6, batch 6.1).
//
// Runs entries (each with its own retry policy) through a small pool, then
// fires Laravel-style callbacks: `catch` on any failure, `then` when
// everything succeeded (or `allowFailures`), `finally` always. Skipped
// members (cancellation) never fail the batch.

import { runWithBatch } from "@kwivajs/core";
import type { Logger } from "@kwivajs/core";

import {
  batchProgress,
  cancelBatch,
  clearBatchRecord,
  createBatchRecord,
} from "../../batch/registry";
import type { BatchProgress, BatchRecord } from "../../batch/registry";
import { isBatchCancelled } from "../../batch/state";
import { BatchCancelledError } from "../../middleware/errors";
import { executeWithRetry } from "../../worker/run-attempt";
import type { RetryRunOptions } from "../../worker/run-attempt";
import type { AnyJob } from "../definition";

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

interface BatchRunContext {
  readonly batch: BatchOptions;
  readonly record: BatchRecord;
  readonly results: unknown[];
  readonly errors: unknown[];
}

/** Run one member: skip when cancelled, else retry-policy execute it. */
async function runMember(ctx: BatchRunContext, index: number): Promise<void> {
  const { batch, record, results, errors } = ctx;
  const entry = batch.jobs[index] as BatchEntry;
  try {
    if (isBatchCancelled(record.id)) {
      record.skipped += 1;
      results[index] = undefined;
      return;
    }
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
    // Control-flow cancellation is a skip; anything else is a member
    // failure the batch reports instead of aborting the whole pool.
    if (error instanceof BatchCancelledError) record.skipped += 1;
    else {
      record.failed += 1;
      errors.push(error);
    }
    results[index] = undefined;
  } finally {
    record.pending -= 1;
  }
}

/** Drain the member queue from shared `state` (one pool worker's loop). */
async function runPool(
  ctx: BatchRunContext,
  state: { next: number }
): Promise<void> {
  for (;;) {
    const index = state.next;
    state.next += 1;
    if (index >= ctx.batch.jobs.length) return;
    await runMember(ctx, index);
  }
}

/**
 * Run entries (each with its own retry policy) through a small pool, then
 * fire Laravel-style callbacks: `catch` on any failure, `then` when
 * everything succeeded (or `allowFailures`), `finally` always. Skipped
 * members (cancellation) never fail the batch.
 */
export async function dispatchBatch(batch: BatchOptions): Promise<BatchResult> {
  const record = createBatchRecord(batch.jobs.length);
  let settled: BatchProgress | undefined;
  const handle: BatchHandle = {
    id: record.id,
    cancel: (): void => {
      cancelBatch(record.id);
    },
    // The registry record is deleted once settled; the last snapshot stays.
    progress: (): BatchProgress | undefined =>
      batchProgress(record.id) ?? settled,
  };
  const results: unknown[] = new Array<unknown>(batch.jobs.length);
  const errors: unknown[] = [];
  const concurrency = Math.max(
    1,
    Math.min(batch.concurrency ?? batch.jobs.length, batch.jobs.length)
  );

  const ctx: BatchRunContext = { batch, record, results, errors };
  const state = { next: 0 };
  const pool: Array<Promise<void>> = [];
  for (let worker = 0; worker < concurrency; worker += 1) {
    pool.push(runPool(ctx, state));
  }
  try {
    await Promise.all(pool);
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
    try {
      await batch.finally?.();
    } finally {
      settled = batchProgress(record.id);
      clearBatchRecord(record.id);
    }
  }
}
