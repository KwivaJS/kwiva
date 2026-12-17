// Single-attempt job execution + retry backoff (M6).
//
// `executeJobOnce` runs ONE attempt: validate input, run the middleware chain
// around the handler, enforce `timeoutMs`. `computeBackoffDelay` sizes the
// sleep between attempts. No serialization keys are needed at this scope —
// the memory engine holds job references.

import { createLogger, error, retryDelay } from "@kwivajs/core";
import type { ExecutionMetadata, Logger } from "@kwivajs/core";

import type { AnyJob, Job, JobExecutionContext } from "./definition";
import { validateJobInput } from "./validation";
import { decryptJobInput } from "../queue/crypto";

/**
 * Delay in ms before the retry following `failedAttempt` (1-based).
 * Delegates to `@kwivajs/core`'s `retryDelay` so the framework has ONE retry
 * policy: exponential doubles per attempt, capped at `maxBackoffMs`, with
 * optional jitter in `[0.5x, 1x]`.
 */
export function computeBackoffDelay(
  job: AnyJob,
  failedAttempt: number,
  random: () => number = Math.random
): number {
  return retryDelay(
    {
      maxAttempts: job.tries,
      delayMs: job.baseDelayMs,
      backoff: job.backoff,
      maxDelayMs: job.maxBackoffMs,
      jitter: job.jitter,
    },
    failedAttempt,
    random
  );
}

/** Reference to one execution attempt (input resolved separately). */
export interface JobRunRef {
  readonly id: string;
  readonly queue: string;
  readonly attempt: number;
  readonly logger?: Logger;
  /** Boundary context captured at dispatch. */
  readonly metadata?: ExecutionMetadata;
  /** Outer cancellation (worker shutdown, explicit cancel). */
  readonly signal?: AbortSignal;
}

/** Rejection that follows an abort signal, with listener cleanup. */
function abortGuard(signal: AbortSignal): {
  promise: Promise<never>;
  cancel: () => void;
} {
  let onAbort: (() => void) | undefined;
  const promise = new Promise<never>((_resolve, reject) => {
    if (signal.aborted) {
      reject(signal.reason);
      return;
    }
    onAbort = () => {
      reject(signal.reason);
    };
    signal.addEventListener("abort", onAbort, { once: true });
  });
  return {
    promise,
    cancel: () => {
      if (onAbort !== undefined) signal.removeEventListener("abort", onAbort);
    },
  };
}

/**
 * Run ONE attempt: validate input, run the middleware chain around the
 * handler, enforce `timeoutMs`. Timeout and outer cancellation abort the
 * signal handed to the handler; the attempt settles on the abort even if the
 * handler ignores it (the handler promise is then abandoned, not forcibly
 * stopped). Throws on validation, middleware, handler, timeout or abort.
 */
export async function executeJobOnce<TInput>(
  job: Job<TInput>,
  rawInput: unknown,
  ref: JobRunRef
): Promise<unknown>;
export async function executeJobOnce(
  job: AnyJob,
  rawInput: unknown,
  ref: JobRunRef
): Promise<unknown>;
export async function executeJobOnce(
  job: AnyJob,
  rawInput: unknown,
  ref: JobRunRef
): Promise<unknown> {
  const logger = ref.logger ?? createLogger();
  const resolved = decryptJobInput(rawInput);
  const input = (await validateJobInput(job, resolved)) as never;

  const timeoutController = new AbortController();
  const outer = ref.signal;
  const signal =
    outer === undefined
      ? timeoutController.signal
      : AbortSignal.any([outer, timeoutController.signal]);
  if (signal.aborted) throw signal.reason;

  const ctx: JobExecutionContext<never> = {
    id: ref.id,
    queue: ref.queue,
    attempt: ref.attempt,
    input,
    logger,
    ...(ref.metadata === undefined ? {} : { metadata: ref.metadata }),
    signal,
  };

  let timer: ReturnType<typeof setTimeout> | undefined;
  if (job.timeoutMs !== undefined) {
    timer = setTimeout(() => {
      timeoutController.abort(
        error("INTERNAL", `job timed out after ${String(job.timeoutMs)}ms`)
      );
    }, job.timeoutMs);
  }

  const invoke = async (index: number): Promise<unknown> => {
    const middleware = job.middleware[index];
    if (middleware === undefined) {
      if (signal.aborted) throw signal.reason;
      const pending = Promise.resolve().then(() => job.handler(input, ctx));
      const guard = abortGuard(signal);
      try {
        return await Promise.race([pending, guard.promise]);
      } finally {
        guard.cancel();
      }
    }
    return (await middleware(ctx as JobExecutionContext<unknown>, () =>
      invoke(index + 1)
    )) as unknown;
  };

  try {
    return await invoke(0);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}
