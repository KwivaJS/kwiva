// Worker: lease jobs, heartbeat, execute, settle (M6, 6.1; leases in Wave 4).
//
// `startWorker` polls `lease(queues, slots, leaseMs)` instead of `due` +
// process-local claims: a leased record is hidden from every other worker
// until it is acked/failed or the lease expires. A heartbeat extends the
// lease while the job runs, so a crashed worker's lease lapses and the record
// is redelivered (its attempt is recorded by the engine).
//
// Each record runs `executeWithRetry` in-process (backoff sleeps use the
// injectable `sleeper`, so tests stay fast), then `ack`s on success or
// `fail`s + records into the failed registry on exhaustion. Input that fails
// schema validation fails fast with no retries. `stop()` halts polling and
// drains in-flight work.

import { createLogger, KwivaError } from "@kwiva/core";
import type { Logger } from "@kwiva/core";

import { assertIntegerAtLeast } from "../config/assert";
import { getFailedRegistry } from "../failed/registry";
import type { FailedRegistry } from "../failed/registry";
import { BatchCancelledError } from "../middleware/errors";
import { getDefaultEngine } from "../queue/default";
import type { QueueEngine, QueuedJobRecord } from "../queue/engine";
import { registerWorkerStats, unregisterWorkerStats } from "../queue/metrics";
import { defaultSleeper, executeAttemptPolicy } from "./run-attempt";
import type { Sleeper } from "./run-attempt";
import {
  settleAborted,
  settleFailure,
  settleRetry,
  settleSuccess,
  startHeartbeat,
  stopHeartbeat,
} from "./settlement";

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
  /**
   * On `stop()`, how long in-flight work may drain before its abort signal
   * fires (default `10_000`; `Infinity` waits forever). Aborted records are
   * requeued, not failed.
   */
  readonly shutdownGraceMs?: number;
  /** Lease duration for a claimed record in ms (default `30_000`). */
  readonly leaseMs?: number;
  /**
   * Heartbeat interval in ms (default `leaseMs / 3`, minimum `1`).
   * `0` disables heartbeats (a long job may then be redelivered).
   */
  readonly heartbeatMs?: number;
  readonly sleeper?: Sleeper;
  readonly engine?: QueueEngine;
  /** Failed-job driver (default: the process-global memory registry). */
  readonly failedRegistry?: FailedRegistry;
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
  readonly shutdownGraceMs: number;
  readonly leaseMs: number;
  readonly heartbeatMs: number;
  readonly sleeper: Sleeper;
  readonly now: () => number;
}

/** Mutable worker runtime shared by the poll/process/schedule steps. */
export interface WorkerState {
  readonly options: NormalizedWorkerOptions;
  readonly engine: QueueEngine;
  readonly failedRegistry: FailedRegistry;
  readonly logger: Logger;
  readonly inFlight: Set<string>;
  readonly tasks: Set<Promise<void>>;
  /** Per-record heartbeat timers (cleared when the record settles). */
  readonly heartbeats: Map<string, ReturnType<typeof setInterval>>;
  /** Per-record cancellation controllers (aborted on shutdown). */
  readonly aborts: Map<string, AbortController>;
  /** Records whose lease lapsed mid-run (settlement must not touch them). */
  readonly lostLeases: Set<string>;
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
  const shutdownGraceMs = options.shutdownGraceMs ?? 10_000;
  if (shutdownGraceMs !== Number.POSITIVE_INFINITY) {
    assertIntegerAtLeast(
      shutdownGraceMs,
      0,
      "startWorker `shutdownGraceMs`"
    );
  }
  const leaseMs = options.leaseMs ?? 30_000;
  assertIntegerAtLeast(leaseMs, 1, "startWorker `leaseMs`");
  const heartbeatMs =
    options.heartbeatMs ?? Math.max(1, Math.floor(leaseMs / 3));
  assertIntegerAtLeast(heartbeatMs, 0, "startWorker `heartbeatMs`");
  return {
    queues: options.queues,
    concurrency,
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

/** Build the mutable worker runtime (sets, counters, tracking helpers). */
export function createWorkerState(
  options: NormalizedWorkerOptions,
  engine: QueueEngine,
  logger: Logger,
  failedRegistry: FailedRegistry
): WorkerState {
  const inFlight = new Set<string>();
  const tasks = new Set<Promise<void>>();
  const heartbeats = new Map<string, ReturnType<typeof setInterval>>();
  const aborts = new Map<string, AbortController>();
  const lostLeases = new Set<string>();
  const counts = { processed: 0, succeeded: 0, failed: 0 };

  const state: WorkerState = {
    options,
    engine,
    failedRegistry,
    logger,
    inFlight,
    tasks,
    heartbeats,
    aborts,
    lostLeases,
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

/**
 * Run one leased record through its retry policy, settle it (ack or fail),
 * and fire hooks. A thrown control-flow/completion error still settles the
 * record, so no poison record is re-selected forever.
 */
export async function processRecord(
  state: WorkerState,
  record: QueuedJobRecord
): Promise<void> {
  const { options, logger } = state;
  const controller = new AbortController();
  state.aborts.set(record.id, controller);
  state.inFlight.add(record.id);
  startHeartbeat(state, record.id);
  let attempts = record.attempts + 1;
  try {
    try {
      const outcome = await executeAttemptPolicy(record.job, record.input, {
        startAttempt: record.attempts + 1,
        sleeper: options.sleeper,
        random: Math.random,
        logger,
        id: record.id,
        queue: record.queue,
        ...(record.metadata === undefined
          ? {}
          : { metadata: record.metadata }),
        signal: controller.signal,
      });
      attempts = outcome.attempts;
      if (state.lostLeases.has(record.id)) {
        logger.warn("lease lost; skipping settlement", {
          queue: record.queue,
          id: record.id,
        });
        return;
      }
      if (outcome.kind === "success") {
        await settleSuccess(
          state,
          record,
          outcome.value,
          attempts,
          controller.signal
        );
      } else if (outcome.kind === "retry") {
        await settleRetry(
          state,
          record,
          outcome.error,
          outcome.attempts,
          outcome.delayMs
        );
      } else {
        await settleFailure(
          state,
          record,
          outcome.error,
          attempts,
          outcome.cancelled,
          controller.signal
        );
      }
    } catch (error: unknown) {
      if (controller.signal.aborted) {
        await settleAborted(state, record, controller.signal.reason);
        return;
      }
      await settleFailure(
        state,
        record,
        error,
        attempts,
        error instanceof BatchCancelledError,
        controller.signal
      );
    }
  } finally {
    state.aborts.delete(record.id);
    stopHeartbeat(state, record.id);
    state.inFlight.delete(record.id);
    state.lostLeases.delete(record.id);
  }
}

/** One poll: lease runnable records into the in-flight set. True when work ran. */
export async function pollOnce(state: WorkerState): Promise<boolean> {
  const { options, engine, counts } = state;
  if (state.stopped) return false;
  if (options.maxJobs !== undefined && counts.processed >= options.maxJobs) {
    state.stopped = true;
    return false;
  }
  const slots = options.concurrency - state.inFlight.size;
  if (slots <= 0) return true;
  const records = await engine.lease(options.queues, slots, options.leaseMs);
  for (const record of records) {
    state.inFlight.add(record.id);
    state.track(processRecord(state, record));
  }
  if (state.emptyStop && records.length === 0 && state.inFlight.size === 0) {
    state.stopped = true;
    return false;
  }
  return records.length > 0 || state.inFlight.size > 0;
}

/** One poll cycle: poll, adapt the interval, and schedule the next poll. */
function runPoll(state: WorkerState): Promise<void> {
  const { options, logger } = state;
  return pollOnce(state)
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
}

/** Schedule the next poll, with idle backoff, honoring `stopped`. */
export function scheduleNext(state: WorkerState): void {
  if (state.stopped) return;
  state.timer = setTimeout(() => {
    void state.track(runPoll(state));
  }, state.interval);
  const withUnref = state.timer as unknown as { unref?: () => void };
  if (typeof withUnref.unref === "function") withUnref.unref();
}

/** Start polling `engine` and executing due jobs. */
export function startWorker(options: WorkerOptions = {}): WorkerHandle {
  const normalized = validateWorkerOptions(options);
  const engine = options.engine ?? getDefaultEngine();
  const failedRegistry = options.failedRegistry ?? getFailedRegistry();
  const baseLogger = options.logger ?? createLogger();
  const logger = baseLogger.child({ scope: "jobs-worker" });
  const state = createWorkerState(normalized, engine, logger, failedRegistry);
  registerWorkerStats(state.readStats);

  void state.track(runPoll(state));

  return {
    stop: async (): Promise<void> => {
      state.stopped = true;
      if (state.timer !== undefined) clearTimeout(state.timer);
      unregisterWorkerStats(state.readStats);
      const grace = normalized.shutdownGraceMs;
      let timer: ReturnType<typeof setTimeout> | undefined;
      if (grace !== Number.POSITIVE_INFINITY) {
        timer = setTimeout(() => {
          for (const controller of state.aborts.values()) {
            controller.abort(
              new KwivaError("INTERNAL", "worker shutting down")
            );
          }
        }, grace);
        const withUnref = timer as unknown as { unref?: () => void };
        if (typeof withUnref.unref === "function") withUnref.unref();
      }
      try {
        // Polls can admit new tasks while draining: await until none remain.
        while (state.tasks.size > 0) {
          await Promise.allSettled([...state.tasks]);
        }
      } finally {
        if (timer !== undefined) clearTimeout(timer);
      }
    },
    stats: state.readStats,
    stopWhenEmpty: (): void => {
      state.emptyStop = true;
    },
  };
}
