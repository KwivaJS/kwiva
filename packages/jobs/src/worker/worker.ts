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

import { assertIntegerAtLeast } from "../config/assert";
import { describeFailure, recordFailed } from "../failed/registry";
import { getDefaultEngine } from "../queue/default";
import type { QueueEngine, QueuedJobRecord } from "../queue/engine";
import { registerWorkerStats, unregisterWorkerStats } from "../queue/metrics";
import { settleUnique } from "../queue/unique";
import { defaultSleeper, executeWithRetry } from "./run-attempt";
import type { Sleeper } from "./run-attempt";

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

/** Fully-resolved worker options (defaults applied; validated). */
interface NormalizedWorkerOptions {
  readonly queues: ReadonlyArray<string> | undefined;
  readonly concurrency: number;
  readonly pollMs: number;
  readonly maxPollMs: number;
  readonly maxJobs: number | undefined;
  readonly sleeper: Sleeper;
  readonly now: () => number;
}

/** Mutable worker runtime shared by the poll/process/schedule steps. */
interface WorkerState {
  readonly options: NormalizedWorkerOptions;
  readonly engine: QueueEngine;
  readonly logger: Logger;
  readonly inFlight: Set<string>;
  readonly tasks: Set<Promise<void>>;
  readonly counts: { processed: number; succeeded: number; failed: number };
  stopped: boolean;
  emptyStop: boolean;
  interval: number;
  timer: ReturnType<typeof setTimeout> | undefined;
  track(pending: Promise<void>): Promise<void>;
  readStats(): WorkerStats;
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
  return {
    queues: options.queues,
    concurrency,
    pollMs,
    maxPollMs,
    maxJobs,
    sleeper: options.sleeper ?? defaultSleeper,
    now: options.now ?? (() => Date.now()),
  };
}

/** Build the mutable worker runtime (sets, counters, tracking helpers). */
export function createWorkerState(
  options: NormalizedWorkerOptions,
  engine: QueueEngine,
  logger: Logger
): WorkerState {
  const inFlight = new Set<string>();
  const tasks = new Set<Promise<void>>();
  const counts = { processed: 0, succeeded: 0, failed: 0 };

  const state: WorkerState = {
    options,
    engine,
    logger,
    inFlight,
    tasks,
    counts,
    stopped: false,
    emptyStop: false,
    interval: options.pollMs,
    timer: undefined,
    track(pending: Promise<void>): Promise<void> {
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
    },
    readStats(): WorkerStats {
      return {
        processed: counts.processed,
        succeeded: counts.succeeded,
        failed: counts.failed,
        inFlight: inFlight.size,
      };
    },
  };
  return state;
}

/** Run one record through its retry policy, ack/fail, and fire hooks. */
export async function processRecord(
  state: WorkerState,
  record: QueuedJobRecord
): Promise<void> {
  const { engine, options, logger, counts } = state;
  state.inFlight.add(record.id);
  try {
    const outcome = await executeWithRetry(record.job, record.input, {
      startAttempt: record.attempts + 1,
      sleeper: options.sleeper,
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
        failedAt: options.now(),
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
    state.inFlight.delete(record.id);
  }
}

/** One poll: admit due records into the in-flight set. True when work ran. */
export async function pollOnce(state: WorkerState): Promise<boolean> {
  const { options, engine, counts } = state;
  if (state.stopped) return false;
  if (options.maxJobs !== undefined && counts.processed >= options.maxJobs) {
    state.stopped = true;
    return false;
  }
  const slots = options.concurrency - state.inFlight.size;
  if (slots <= 0) return true;
  const candidates = engine
    .due(options.now())
    .filter(
      (record) =>
        !state.inFlight.has(record.id) &&
        (options.queues === undefined || options.queues.includes(record.queue))
    )
    .slice(0, slots);
  for (const record of candidates) {
    if (state.stopped) return false;
    state.inFlight.add(record.id);
    state.track(processRecord(state, record));
  }
  if (state.emptyStop && candidates.length === 0 && state.inFlight.size === 0) {
    state.stopped = true;
    return false;
  }
  return candidates.length > 0 || state.inFlight.size > 0;
}

/** Schedule the next poll, with idle backoff, honoring `stopped`. */
export function scheduleNext(state: WorkerState): void {
  if (state.stopped) return;
  const { options, logger } = state;
  state.timer = setTimeout(() => {
    void pollOnce(state)
      .then((worked) => {
        state.interval = worked
          ? options.pollMs
          : Math.min(state.interval * 2, options.maxPollMs);
        scheduleNext(state);
      })
      .catch((err: unknown) => {
        logger.error("worker poll failed", {
          error: err instanceof Error ? err.message : String(err),
        });
        scheduleNext(state);
      });
  }, state.interval);
  const withUnref = state.timer as unknown as { unref?: () => void };
  if (typeof withUnref.unref === "function") withUnref.unref();
}

/** Start polling `engine` and executing due jobs. */
export function startWorker(options: WorkerOptions = {}): WorkerHandle {
  const normalized = validateWorkerOptions(options);
  const engine = options.engine ?? getDefaultEngine();
  const baseLogger = options.logger ?? createLogger();
  const logger = baseLogger.child({ scope: "jobs-worker" });
  const state = createWorkerState(normalized, engine, logger);
  registerWorkerStats(state.readStats);

  void pollOnce(state).then((worked) => {
    state.interval = worked
      ? normalized.pollMs
      : Math.min(state.interval * 2, normalized.maxPollMs);
    scheduleNext(state);
  });

  return {
    stop: async (): Promise<void> => {
      state.stopped = true;
      if (state.timer !== undefined) clearTimeout(state.timer);
      unregisterWorkerStats(state.readStats);
      await Promise.allSettled(state.tasks);
    },
    stats: state.readStats,
    stopWhenEmpty: (): void => {
      state.emptyStop = true;
    },
  };
}
