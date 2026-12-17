// Shared attempt runner: one validated attempt + the lifecycle event/hook
// flow, used by `executeWithRetry` (worker/chains/batches) and `dispatchSync`.
//
// `runAttempt` emits `processing`, runs the attempt, then `processed` on
// success. Failures are returned un-emitted so the caller decides between
// retrying (backoff/release) and terminal `failed`.

import { createLogger, ValidationError } from "@kwivajs/core";
import type { Logger } from "@kwivajs/core";

import { computeBackoffDelay, executeJobOnce } from "../job/execution";
import type { AnyJob, Job } from "../job/definition";
import { emitJobEvent } from "../events/job-events";
import { BatchCancelledError, JobReleaseError } from "../middleware/errors";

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
  /** Boundary context captured at dispatch, handed to the handler. */
  readonly metadata?: import("@kwivajs/core").ExecutionMetadata;
  /** Cancellation signal: aborts the attempt and any backoff sleep. */
  readonly signal?: AbortSignal;
}

/** Sleep, but reject as soon as `signal` aborts. */
async function sleepOrAbort(
  sleeper: Sleeper,
  ms: number,
  signal?: AbortSignal
): Promise<void> {
  if (signal === undefined) {
    await sleeper(ms);
    return;
  }
  if (signal.aborted) throw signal.reason;
  let onAbort: (() => void) | undefined;
  const aborted = new Promise<never>((_resolve, reject) => {
    onAbort = () => {
      reject(signal.reason);
    };
    signal.addEventListener("abort", onAbort, { once: true });
  });
  try {
    await Promise.race([sleeper(ms), aborted]);
  } finally {
    if (onAbort !== undefined) signal.removeEventListener("abort", onAbort);
  }
}

/** Terminal outcome of `executeWithRetry` (never throws for job failure). */
export type RetryResult =
  | { readonly ok: true; readonly value: unknown; readonly attempts: number }
  | { readonly ok: false; readonly error: unknown; readonly attempts: number };

interface AttemptRef {
  readonly job: AnyJob;
  readonly id: string;
  readonly queue: string;
  readonly logger: Logger;
  readonly metadata?: import("@kwivajs/core").ExecutionMetadata;
}

/** Outcome of one attempt (events emitted; failure not yet terminal). */
export type AttemptOutcome =
  | { readonly ok: true; readonly value: unknown }
  | { readonly ok: false; readonly error: unknown };

/**
 * Run one attempt with lifecycle events: `processing` before, `processed` on
 * success. Failure is returned for the caller to classify (retry vs fail).
 */
export async function runAttempt(
  job: AnyJob,
  rawInput: unknown,
  ref: {
    id: string;
    queue: string;
    attempt: number;
    logger: Logger;
    metadata?: import("@kwivajs/core").ExecutionMetadata;
    signal?: AbortSignal;
  }
): Promise<AttemptOutcome> {
  await emitJobEvent("processing", {
    job,
    id: ref.id,
    queue: ref.queue,
    attempt: ref.attempt,
  });
  try {
    const value = await executeJobOnce(job, rawInput, {
      id: ref.id,
      queue: ref.queue,
      attempt: ref.attempt,
      logger: ref.logger,
      ...(ref.metadata === undefined ? {} : { metadata: ref.metadata }),
      ...(ref.signal === undefined ? {} : { signal: ref.signal }),
    });
    await emitJobEvent("processed", {
      job,
      id: ref.id,
      queue: ref.queue,
      attempt: ref.attempt,
      result: value,
    });
    return { ok: true, value };
  } catch (error) {
    return { ok: false, error };
  }
}

/** Outcome of one worker attempt under the job's retry policy. */
export type AttemptPolicyResult =
  | {
      readonly kind: "success";
      readonly value: unknown;
      readonly attempts: number;
    }
  | {
      readonly kind: "retry";
      readonly error: unknown;
      readonly attempts: number;
      readonly delayMs: number;
    }
  | {
      readonly kind: "terminal";
      readonly error: unknown;
      readonly attempts: number;
      readonly cancelled: boolean;
    };

/**
 * Run ONE attempt and classify it for a durable worker: success, a retry that
 * the caller must persist (backoff delay), or a terminal outcome. Release
 * errors (throttle/overlap) still sleep in-process because they do not consume
 * an attempt; all ordinary retries leave the process.
 */
export async function executeAttemptPolicy(
  job: AnyJob,
  rawInput: unknown,
  opts: RetryRunOptions = {}
): Promise<AttemptPolicyResult> {
  const sleeper = opts.sleeper ?? defaultSleeper;
  const random = opts.random ?? Math.random;
  const logger = opts.logger ?? createLogger();
  const id = opts.id ?? crypto.randomUUID();
  const queue = opts.queue ?? job.queue;
  const signal = opts.signal;
  const metadata = opts.metadata;
  let attempt = opts.startAttempt ?? 1;
  let releases = 0;

  for (;;) {
    if (signal?.aborted) throw signal.reason;
    const outcome = await runAttempt(job, rawInput, {
      id,
      queue,
      attempt,
      logger,
      ...(metadata === undefined ? {} : { metadata }),
      ...(signal === undefined ? {} : { signal }),
    });
    if (outcome.ok) {
      return { kind: "success", value: outcome.value, attempts: attempt };
    }
    if (signal?.aborted) throw signal.reason;
    const err = outcome.error;
    if (err instanceof BatchCancelledError) {
      return {
        kind: "terminal",
        error: err,
        attempts: attempt,
        cancelled: true,
      };
    }
    if (err instanceof JobReleaseError && releases < job.tries) {
      releases += 1;
      await emitJobEvent("retrying", {
        job,
        id,
        queue,
        attempt,
        delayMs: err.delayMs,
      });
      await sleepOrAbort(sleeper, err.delayMs, signal);
      continue;
    }
    if (err instanceof ValidationError || attempt >= job.tries) {
      await emitJobEvent("failed", { job, id, queue, attempt, error: err });
      return {
        kind: "terminal",
        error: err,
        attempts: attempt,
        cancelled: false,
      };
    }
    const delayMs = computeBackoffDelay(job, attempt, random);
    await emitJobEvent("retrying", {
      job,
      id,
      queue,
      attempt,
      delayMs,
    });
    return { kind: "retry", error: err, attempts: attempt, delayMs };
  }
}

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

  const signal = opts.signal;
  const base: AttemptRef = { job, id, queue, logger };
  let attempt = start;
  let releases = 0;
  for (;;) {
    if (signal?.aborted) throw signal.reason;
    const outcome = await runAttempt(job, rawInput, {
      ...base,
      attempt,
      ...(signal === undefined ? {} : { signal }),
    });
    if (outcome.ok)
      return { ok: true, value: outcome.value, attempts: attempt };
    if (signal?.aborted) throw signal.reason;
    const err = outcome.error;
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
      await sleepOrAbort(sleeper, err.delayMs, signal);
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
    await sleepOrAbort(sleeper, delay, signal);
    attempt += 1;
  }
}
