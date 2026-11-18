// Failed-job registry (M6, batch 6.1).
//
// Module-level append-only log of terminally failed jobs (retries exhausted
// or input invalid). Query with `failedJobs()`, age out with `pruneFailed()`.
// The worker records here; `clearFailed()` exists for test isolation.

import { KwivaError } from "@kwiva/core";

import type { AnyJob } from "../job/definition";

/** A terminally failed job. */
export interface FailedJob {
  readonly id: string;
  readonly queue: string;
  /** Total attempts made (including the first). */
  readonly attempts: number;
  readonly input: unknown;
  /** The job reference (present when recorded by the worker; enables retry). */
  readonly job?: AnyJob;
  /** Human-readable failure message. */
  readonly error: string;
  /** Stable `KwivaError` code when the failure is typed. */
  readonly errorCode?: string;
  /** Epoch ms of the terminal failure. */
  readonly failedAt: number;
}

const registry: FailedJob[] = [];

/** Summarize any thrown value into log-safe failure fields. */
export function describeFailure(error: unknown): {
  error: string;
  errorCode?: string;
} {
  if (error instanceof KwivaError) {
    return { error: error.message, errorCode: error.code };
  }
  if (error instanceof Error) {
    return { error: error.message };
  }
  return { error: String(error) };
}

/** Append a failed job to the registry. */
export function recordFailed(job: FailedJob): FailedJob {
  registry.push(job);
  return job;
}

/** Snapshot of failed jobs, oldest first. */
export function failedJobs(): FailedJob[] {
  return [...registry];
}

/**
 * Remove one failed record by id (retry takes ownership). Returns the
 * removed record, or undefined for unknown ids.
 */
export function removeFailed(id: string): FailedJob | undefined {
  const index = registry.findIndex((entry) => entry.id === id);
  if (index === -1) return undefined;
  const [removed] = registry.splice(index, 1);
  return removed;
}

/**
 * Drop failures at or before `now - olderThanMs`. Returns the pruned count.
 */
export function pruneFailed(
  olderThanMs: number,
  now: number = Date.now()
): number {
  const cutoff = now - olderThanMs;
  const before = registry.length;
  for (let index = registry.length - 1; index >= 0; index -= 1) {
    const entry = registry[index];
    if (entry !== undefined && entry.failedAt <= cutoff) {
      registry.splice(index, 1);
    }
  }
  return before - registry.length;
}

/** Empty the registry (tests only). */
export function clearFailed(): void {
  registry.length = 0;
}
