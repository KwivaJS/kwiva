// Failed-job registry (M6, batch 6.1; driver-based in Wave 4).
//
// A `FailedRegistry` is the driver interface: the worker records terminal
// failures through it and operators query/prune/retry from it. The default
// driver is in-memory (dev/test); a durable driver (database-backed in
// `@kwivajs/jobs-pg-boss`) can be passed to a worker or job runtime. The
// module-level helpers below are the deprecated process-global facade over
// the default in-memory driver.

import { KwivaError } from "@kwivajs/core";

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

/**
 * Pluggable failed-job store. Methods may be synchronous (memory driver) or
 * asynchronous (database driver); callers always `await` the result.
 */
export interface FailedRegistry {
  record(failure: FailedJob): FailedJob | Promise<FailedJob>;
  list(): FailedJob[] | Promise<FailedJob[]>;
  remove(id: string): FailedJob | undefined | Promise<FailedJob | undefined>;
  /** Drop failures at or before `now - olderThanMs`; returns the count. */
  prune(olderThanMs: number, now?: number): number | Promise<number>;
  clear(): void | Promise<void>;
}

/** In-memory registry (synchronous results). */
export interface MemoryFailedRegistry extends FailedRegistry {
  record(failure: FailedJob): FailedJob;
  list(): FailedJob[];
  remove(id: string): FailedJob | undefined;
  prune(olderThanMs: number, now?: number): number;
  clear(): void;
}

/** Create an isolated in-memory failed registry. */
export function createMemoryFailedRegistry(): MemoryFailedRegistry {
  const entries: FailedJob[] = [];
  return {
    record(failure: FailedJob): FailedJob {
      entries.push(failure);
      return failure;
    },
    list(): FailedJob[] {
      return [...entries];
    },
    remove(id: string): FailedJob | undefined {
      const index = entries.findIndex((entry) => entry.id === id);
      if (index === -1) return undefined;
      const [removed] = entries.splice(index, 1);
      return removed;
    },
    prune(olderThanMs: number, now: number = Date.now()): number {
      const cutoff = now - olderThanMs;
      const before = entries.length;
      for (let index = entries.length - 1; index >= 0; index -= 1) {
        const entry = entries[index];
        if (entry !== undefined && entry.failedAt <= cutoff) {
          entries.splice(index, 1);
        }
      }
      return before - entries.length;
    },
    clear(): void {
      entries.length = 0;
    },
  };
}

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

let registry: MemoryFailedRegistry = createMemoryFailedRegistry();

/** The process-global registry (deprecated: pass one explicitly instead). */
export function getFailedRegistry(): FailedRegistry {
  return registry;
}

/** Restore a fresh in-memory registry (tests). */
export function resetFailedRegistry(): void {
  registry = createMemoryFailedRegistry();
}

// ---------------------------------------------------------------------------
// Deprecated process-global facade (kept for existing sync callers).
// ---------------------------------------------------------------------------

/** Append a failed job to the default registry. */
export function recordFailed(job: FailedJob): FailedJob {
  return registry.record(job);
}

/** Snapshot of failed jobs, oldest first. */
export function failedJobs(): FailedJob[] {
  return registry.list();
}

/**
 * Remove one failed record by id (retry takes ownership). Returns the
 * removed record, or undefined for unknown ids.
 */
export function removeFailed(id: string): FailedJob | undefined {
  return registry.remove(id);
}

/** Drop failures at or before `now - olderThanMs`. Returns the pruned count. */
export function pruneFailed(
  olderThanMs: number,
  now: number = Date.now()
): number {
  return registry.prune(olderThanMs, now);
}

/** Empty the registry (tests only). */
export function clearFailed(): void {
  registry.clear();
}
