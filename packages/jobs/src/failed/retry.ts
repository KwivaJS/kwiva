// Failed-job retry (Laravel `queue:retry`) (M6, batch 6.1; driver-based in
// Wave 4). Works against any `FailedRegistry`; the process-global registry is
// only the default.

import type { Logger } from "@kwivajs/core";

import { dispatch } from "../job/dispatch";
import type { Job } from "../job/definition";
import { decryptJobInput } from "../queue/crypto";
import type { QueueEngine } from "../queue/engine";
import { getFailedRegistry } from "./registry";
import type { FailedRegistry } from "./registry";

/** Options for `retryFailed` / `retryAllFailed`. */
export interface RetryFailedOptions {
  readonly engine?: QueueEngine;
  readonly logger?: Logger;
  readonly now?: () => number;
  /** Failed-job driver (default: the process-global memory registry). */
  readonly registry?: FailedRegistry;
}

/**
 * Re-enqueue one failed record with a fresh attempt budget (queue
 * preserved). Records without a job reference (hand-recorded) cannot retry.
 * The input is decrypted first (dispatch re-encrypts per policy) and the
 * failed record is removed only after the new dispatch succeeds, so a failed
 * retry never loses the job. Returns the new record id, or null for
 * unknown/unretryable ids.
 */
export async function retryFailed(
  id: string,
  opts: RetryFailedOptions = {}
): Promise<string | null> {
  const registry = opts.registry ?? getFailedRegistry();
  const failed = (await registry.list()).find((entry) => entry.id === id);
  if (failed === undefined || failed.job === undefined) return null;
  // `AnyJob` erases the input to `never` (execution re-validates at
  // runtime); the cast restores dispatchability of the recorded pair.
  const job = failed.job as Job<unknown>;
  const input = decryptJobInput(failed.input);
  const newId = await dispatch(job, input, {
    queue: failed.queue,
    ...(opts.engine !== undefined ? { engine: opts.engine } : {}),
    ...(opts.now !== undefined ? { now: opts.now } : {}),
  });
  await registry.remove(id);
  return newId;
}

/**
 * Re-enqueue every retryable failed record. Returns the new record ids in
 * registry order (oldest first).
 */
export async function retryAllFailed(
  opts: RetryFailedOptions = {}
): Promise<string[]> {
  const registry = opts.registry ?? getFailedRegistry();
  const ids: string[] = [];
  for (const failed of await registry.list()) {
    const id = await retryFailed(failed.id, { ...opts, registry });
    if (id !== null) ids.push(id);
  }
  return ids;
}
