// Failed-job retry (Laravel `queue:retry`) (M6, batch 6.1).

import type { Logger } from "@kwiva/core";

import { dispatch } from "../job/dispatch";
import type { Job } from "../job/definition";
import type { QueueEngine } from "../queue/engine";
import { failedJobs, removeFailed } from "./registry";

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
