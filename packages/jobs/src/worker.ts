// Worker: poll the queue, execute jobs, retry with backoff (M6, 6.1).
//
// `startWorker` polls `due(now)` and runs jobs up to `concurrency` in
// parallel. Each record runs `executeWithRetry` in-process (backoff sleeps
// use the injectable `sleeper`, so tests stay fast), then `ack`s on success
// or `fail`s + records into the failed registry on exhaustion. Input that
// fails schema validation fails fast with no retries. `stop()` halts polling
// and drains in-flight work.
//
// Crash-recovery redelivery (visibility timeouts, re-queue on worker death)
// is DEFERRED — the memory engine is single-process and in-flight records
// are tracked, not leased. A durable driver will add leases later.

import { createLogger } from "@kwiva/core";
import type { Logger } from "@kwiva/core";
import { computeBackoffDelay, executeJobOnce } from "./define-job";
import type { AnyJob, Job } from "./define-job";
import { ValidationError } from "@kwiva/core";
import { BatchCancelledError, JobReleaseError } from "./middleware";
import { emitJobEvent } from "./job-events";
import { getDefaultEngine } from "./queue";
import type { QueueEngine, QueuedJobRecord } from "./queue";
import { registerWorkerStats, unregisterWorkerStats } from "./metrics";
import { settleUnique } from "./unique";
import { describeFailure, recordFailed } from "./failed";

/** Injectable delay (`(ms) => Promise`) — swap for a recorder in tests. */
export type Sleeper = (ms: number) => Promise<void>;

/** Real-timer sleeper. */
export function defaultSleeper(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

export interface RetryRunOptions {
  /** 1-based attempt to start from (default `1`). */
  readonly startAttempt?: number;
  readonly sleeper?: Sleeper;
  readonly random?: () => number;
  readonly logger?: Logger;
  readonly id?: string;
  readonly queue?: string;
}

/** Terminal outcome of `executeWithRetry` (never throws for job failure). */
export type RetryResult =
  | { readonly ok: true; readonly value: unknown; readonly attempts: number }
  | { readonly ok: false; readonly error: unknown; readonly attempts: number };

/**
 * Run a job through its full retry policy in-process: up to `tries` total
 * attempts with backoff+jitter sleeps between them. Validation failures are
 * fail-fast (no retries). `JobReleaseError` (throttle/overlap contention)
 * sleeps `delayMs` and reruns the SAME attempt without consuming a try
 * (bounded by `tries` releases, then the normal policy applies).
 * `BatchCancelledError` propagates untouched (control flow, not failure).
 * Returns the outcome — never throws for job failure (only for
 * sleeper/hook misuse and batch cancellation).
 */
export async function executeWithRetry<TInput>(
  job: Job<TInput>,
  rawInput: unknown,
  opts?: RetryRunOptions
): Promise<RetryResult>;
export async function executeWithRetry(
  job: AnyJob,
  rawInput: unknown,
  opts?: RetryRunOptions
): Promise<RetryResult>;
export async function executeWithRetry(
  job: AnyJob,
  rawInput: unknown,
  opts: RetryRunOptions = {}
): Promise<RetryResult> {
  const sleeper = opts.sleeper ?? defaultSleeper;
  const random = opts.random ?? Math.random;
  const logger = opts.logger ?? createLogger();
  const id = opts.id ?? crypto.randomUUID();
  const queue = opts.queue ?? job.queue;
  const start = opts.startAttempt ?? 1;

  let attempt = start;
  let releases = 0;
  for (;;) {
    await emitJobEvent("processing", { job, id, queue, attempt });
    try {
      const value = await executeJobOnce(job, rawInput, {
        id,
        queue,
        attempt,
        logger,
      });
      await emitJobEvent("processed", {
        job,
        id,
        queue,
        attempt,
        result: value,
      });
      return { ok: true, value, attempts: attempt };
    } catch (err) {
      if (err instanceof BatchCancelledError) throw err;
      if (err instanceof JobReleaseError && releases < job.tries) {
        releases += 1;
        await emitJobEvent("retrying", {
          job,
          id,
          queue,
          attempt,
          delayMs: err.delayMs,
        });
        await sleeper(err.delayMs);
        continue;
      }
      const last = attempt >= start + job.tries - 1;
      if (err instanceof ValidationError || last) {
        await emitJobEvent("failed", { job, id, queue, attempt, error: err });
        return { ok: false, error: err, attempts: attempt };
      }
      const delay = computeBackoffDelay(job, attempt, random);
      await emitJobEvent("retrying", {
        job,
        id,
        queue,
        attempt,
        delayMs: delay,
      });
      await sleeper(delay);
      attempt += 1;
    }
  }
}

export interface WorkerOptions {
  /** Queues to drain (default: all). */
  readonly queues?: ReadonlyArray<string>;
  /** Max parallel in-flight jobs (default `4`). */
  readonly concurrency?: number;
  /** Base poll interval in ms (default `100`). */
  readonly pollMs?: number;
  /**
   * Idle backoff cap in ms (default: `pollMs` = disabled). When a poll finds
   * nothing due, the interval doubles up to this cap and resets on work.
   */
  readonly maxPollMs?: number;
  /**
   * Stop scheduling after this many terminal outcomes (default: unbounded).
   * In-flight jobs drain; the count may overshoot while they settle.
   */
  readonly maxJobs?: number;
  readonly sleeper?: Sleeper;
  readonly engine?: QueueEngine;
  readonly logger?: Logger;
  readonly now?: () => number;
}

/** Live worker stats snapshot. */
export interface WorkerStats {
  readonly processed: number;
  readonly succeeded: number;
  readonly failed: number;
  readonly inFlight: number;
}

/** Running worker handle. `stop()` halts polling and drains in-flight. */
export interface WorkerHandle {
  readonly stop: () => Promise<void>;
  readonly stats: () => WorkerStats;
  /**
   * Stop once the visible queues drain (nothing due, nothing in flight).
   * Delayed (`runAt` future) records are NOT awaited — quiescence only.
   */
  readonly stopWhenEmpty: () => void;
}

/** Start polling `engine` and executing due jobs. */
export function startWorker(options: WorkerOptions = {}): WorkerHandle {
  const engine = options.engine ?? getDefaultEngine();
  const baseLogger = options.logger ?? createLogger();
  const logger = baseLogger.child({ scope: "jobs-worker" });
  const concurrency = options.concurrency ?? 4;
  if (!Number.isInteger(concurrency) || concurrency < 1) {
    throw new TypeError(
      `startWorker \`concurrency\` must be an integer >= 1, got ${String(concurrency)}`
    );
  }
  const pollMs = options.pollMs ?? 100;
  if (!Number.isInteger(pollMs) || pollMs < 1) {
    throw new TypeError(
      `startWorker \`pollMs\` must be an integer >= 1, got ${String(pollMs)}`
    );
  }
  const maxPollMs = options.maxPollMs ?? pollMs;
  if (!Number.isInteger(maxPollMs) || maxPollMs < pollMs) {
    throw new TypeError(
      `startWorker \`maxPollMs\` must be an integer >= pollMs, got ${String(maxPollMs)}`
    );
  }
  const maxJobs = options.maxJobs;
  if (maxJobs !== undefined && (!Number.isInteger(maxJobs) || maxJobs < 1)) {
    throw new TypeError(
      `startWorker \`maxJobs\` must be an integer >= 1, got ${String(maxJobs)}`
    );
  }
  const sleeper = options.sleeper ?? defaultSleeper;
  const now = options.now ?? (() => Date.now());

  const inFlight = new Set<string>();
  const tasks = new Set<Promise<void>>();
  const counts = { processed: 0, succeeded: 0, failed: 0 };
  let stopped = false;
  let emptyStop = false;
  let interval = pollMs;

  const track = (pending: Promise<void>): Promise<void> => {
    const tracked = pending
      .catch((err: unknown) => {
        logger.error("job task crashed", {
          error: err instanceof Error ? err.message : String(err),
        });
      })
      .finally(() => {
        tasks.delete(tracked);
      });
    tasks.add(tracked);
    return tracked;
  };

  const process = async (record: QueuedJobRecord): Promise<void> => {
    inFlight.add(record.id);
    try {
      const outcome = await executeWithRetry(record.job, record.input, {
        startAttempt: record.attempts + 1,
        sleeper,
        random: Math.random,
        logger,
        id: record.id,
        queue: record.queue,
      });
      const attempts = record.attempts + outcome.attempts;
      if (outcome.ok) {
        engine.ack(record.id);
        if (record.uniqueKey !== undefined) {
          settleUnique(record.uniqueKey, record.id, record.job.unique?.ttlMs);
        }
        counts.processed += 1;
        counts.succeeded += 1;
        logger.info("job succeeded", { queue: record.queue });
        try {
          await record.job.onSuccess?.({
            id: record.id,
            queue: record.queue,
            attempt: attempts,
            input: record.input as never,
            logger,
            result: outcome.value,
          });
        } catch (hookErr: unknown) {
          logger.error("job onSuccess hook failed", {
            error: hookErr instanceof Error ? hookErr.message : String(hookErr),
          });
        }
      } else {
        engine.fail(record.id, outcome.error);
        if (record.uniqueKey !== undefined) {
          settleUnique(record.uniqueKey, record.id, record.job.unique?.ttlMs);
        }
        const failure = describeFailure(outcome.error);
        recordFailed({
          id: record.id,
          queue: record.queue,
          attempts,
          input: record.input,
          job: record.job,
          error: failure.error,
          ...(failure.errorCode !== undefined
            ? { errorCode: failure.errorCode }
            : {}),
          failedAt: now(),
        });
        counts.processed += 1;
        counts.failed += 1;
        logger.error("job failed", {
          queue: record.queue,
          attempts,
          error: failure.error,
        });
        try {
          await record.job.onFailure?.({
            id: record.id,
            queue: record.queue,
            attempt: attempts,
            input: record.input as never,
            logger,
            error: outcome.error,
            attempts,
          });
        } catch (hookErr: unknown) {
          logger.error("job onFailure hook failed", {
            error: hookErr instanceof Error ? hookErr.message : String(hookErr),
          });
        }
      }
    } finally {
      inFlight.delete(record.id);
    }
  };

  const poll = async (): Promise<boolean> => {
    if (stopped) return false;
    if (maxJobs !== undefined && counts.processed >= maxJobs) {
      stopped = true;
      return false;
    }
    const slots = concurrency - inFlight.size;
    if (slots <= 0) return true;
    const candidates = engine
      .due(now())
      .filter(
        (record) =>
          !inFlight.has(record.id) &&
          (options.queues === undefined ||
            options.queues.includes(record.queue))
      )
      .slice(0, slots);
    for (const record of candidates) {
      if (stopped) return false;
      inFlight.add(record.id);
      track(process(record));
    }
    if (emptyStop && candidates.length === 0 && inFlight.size === 0) {
      stopped = true;
      return false;
    }
    return candidates.length > 0 || inFlight.size > 0;
  };

  let timer: ReturnType<typeof setTimeout> | undefined;
  const schedule = (): void => {
    if (stopped) return;
    timer = setTimeout(() => {
      void poll()
        .then((worked) => {
          interval = worked ? pollMs : Math.min(interval * 2, maxPollMs);
          schedule();
        })
        .catch((err: unknown) => {
          logger.error("worker poll failed", {
            error: err instanceof Error ? err.message : String(err),
          });
          schedule();
        });
    }, interval);
    const withUnref = timer as unknown as { unref?: () => void };
    if (typeof withUnref.unref === "function") withUnref.unref();
  };
  void poll().then((worked) => {
    interval = worked ? pollMs : Math.min(interval * 2, maxPollMs);
    schedule();
  });

  const readStats = (): WorkerStats => ({
    processed: counts.processed,
    succeeded: counts.succeeded,
    failed: counts.failed,
    inFlight: inFlight.size,
  });
  registerWorkerStats(readStats);

  return {
    stop: async (): Promise<void> => {
      stopped = true;
      if (timer !== undefined) clearTimeout(timer);
      unregisterWorkerStats(readStats);
      await Promise.allSettled(tasks);
    },
    stats: readStats,
    stopWhenEmpty: (): void => {
      emptyStop = true;
    },
  };
}
