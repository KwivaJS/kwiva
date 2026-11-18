// Single-attempt job execution + retry backoff (M6).
//
// `executeJobOnce` runs ONE attempt: validate input, run the middleware chain
// around the handler, enforce `timeoutMs`. `computeBackoffDelay` sizes the
// sleep between attempts. No serialization keys are needed at this scope —
// the memory engine holds job references.

import { createLogger, error } from "@kwiva/core";
import type { Logger } from "@kwiva/core";

import type { AnyJob, Job, JobExecutionContext } from "./definition";
import { validateJobInput } from "./validation";
import { decryptJobInput } from "../queue/crypto";

/**
 * Delay in ms before the retry following `failedAttempt` (1-based).
 * Exponential: `base * 2^(failedAttempt-1)`, capped at `maxBackoffMs`.
 * Jitter (default on): `capped * (0.5 + random()*0.5)`.
 */
export function computeBackoffDelay(
  job: AnyJob,
  failedAttempt: number,
  random: () => number = Math.random
): number {
  const base =
    job.backoff === "fixed"
      ? job.baseDelayMs
      : job.baseDelayMs * 2 ** (failedAttempt - 1);
  const capped = Math.min(base, job.maxBackoffMs);
  if (!job.jitter) return capped;
  return Math.floor(capped * (0.5 + random() * 0.5));
}

/** Reference to one execution attempt (input resolved separately). */
export interface JobRunRef {
  readonly id: string;
  readonly queue: string;
  readonly attempt: number;
  readonly logger?: Logger;
}

function timeoutAfter(ms: number): {
  promise: Promise<never>;
  cancel: () => void;
} {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const promise = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      reject(error("INTERNAL", `job timed out after ${String(ms)}ms`));
    }, ms);
  });
  return {
    promise,
    cancel: () => {
      if (timer !== undefined) clearTimeout(timer);
    },
  };
}

/**
 * Run ONE attempt: validate input, run the middleware chain around the
 * handler, enforce `timeoutMs` (race — the handler promise is abandoned, not
 * cancelled, on timeout). Throws on validation, middleware, handler, or
 * timeout failure.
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
  const ctx: JobExecutionContext<never> = {
    id: ref.id,
    queue: ref.queue,
    attempt: ref.attempt,
    input,
    logger,
  };
  const invoke = async (index: number): Promise<unknown> => {
    const middleware = job.middleware[index];
    if (middleware === undefined) {
      const pending = Promise.resolve().then(() => job.handler(input, ctx));
      if (job.timeoutMs === undefined) return pending;
      const guard = timeoutAfter(job.timeoutMs);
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
  return invoke(0);
}
