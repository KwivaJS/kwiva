// Worker option normalization and validation.
//
// Kept apart from the worker loop so both stay inside the size budget.

import { assertIntegerAtLeast } from "../config/assert";

import { defaultSleeper, type Sleeper } from "./run-attempt";
import type { WorkerOptions } from "./worker";

/** Fully-resolved worker options (defaults applied; validated). */
export interface NormalizedWorkerOptions {
  readonly queues: ReadonlyArray<string> | undefined;
  readonly concurrency: number;
  readonly queueConcurrency: Readonly<Record<string, number>> | undefined;
  readonly pollMs: number;
  readonly maxPollMs: number;
  readonly maxJobs: number | undefined;
  readonly shutdownGraceMs: number;
  readonly leaseMs: number;
  readonly heartbeatMs: number;
  readonly sleeper: Sleeper;
  readonly now: () => number;
}

/** Apply defaults and validate `startWorker` options (throws `TypeError`). */
export function validateWorkerOptions(
  options: WorkerOptions
): NormalizedWorkerOptions {
  const concurrency = options.concurrency ?? 4;
  assertIntegerAtLeast(concurrency, 1, "startWorker `concurrency`");
  const pollMs = options.pollMs ?? 100;
  assertIntegerAtLeast(pollMs, 1, "startWorker `pollMs`");
  const maxPollMs = options.maxPollMs ?? pollMs;
  assertIntegerAtLeast(maxPollMs, pollMs, "startWorker `maxPollMs`", {
    minText: "pollMs",
  });
  const maxJobs = options.maxJobs;
  if (maxJobs !== undefined) {
    assertIntegerAtLeast(maxJobs, 1, "startWorker `maxJobs`");
  }
  const queueConcurrency = options.queueConcurrency;
  if (queueConcurrency !== undefined) {
    for (const [queue, limit] of Object.entries(queueConcurrency)) {
      assertIntegerAtLeast(limit, 1, `startWorker queueConcurrency["${queue}"]`);
    }
  }
  const shutdownGraceMs = options.shutdownGraceMs ?? 10_000;
  if (shutdownGraceMs !== Number.POSITIVE_INFINITY) {
    assertIntegerAtLeast(shutdownGraceMs, 0, "startWorker `shutdownGraceMs`");
  }
  const leaseMs = options.leaseMs ?? 30_000;
  assertIntegerAtLeast(leaseMs, 1, "startWorker `leaseMs`");
  const heartbeatMs =
    options.heartbeatMs ?? Math.max(1, Math.floor(leaseMs / 3));
  assertIntegerAtLeast(heartbeatMs, 0, "startWorker `heartbeatMs`");
  return {
    queues: options.queues,
    concurrency,
    queueConcurrency,
    pollMs,
    maxPollMs,
    maxJobs,
    shutdownGraceMs,
    leaseMs,
    heartbeatMs,
    sleeper: options.sleeper ?? defaultSleeper,
    now: options.now ?? (() => Date.now()),
  };
}
