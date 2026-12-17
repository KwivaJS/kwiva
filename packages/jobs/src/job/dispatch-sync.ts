// dispatchSync — run one attempt inline (tests/simple flows) (M6, 6.1).

import { captureExecutionMetadata, createLogger } from "@kwivajs/core";
import type { Logger } from "@kwivajs/core";

import { emitJobEvent } from "../events/job-events";
import { runAttempt } from "../worker/run-attempt";
import type { AnyJob, Job } from "./definition";
import { validateJobInput } from "./validation";

export interface DispatchSyncOptions {
  readonly queue?: string;
  readonly logger?: Logger;
}

/**
 * Run one attempt inline and return the handler result. Validates first,
 * fires `onSuccess`/`onFailure` around the single attempt (no retries —
 * use the worker or chains for retry policies). Throws on failure.
 */
export async function dispatchSync<TInput>(
  job: Job<TInput>,
  input: TInput,
  opts: DispatchSyncOptions = {}
): Promise<unknown> {
  const logger = opts.logger ?? createLogger();
  const queue = opts.queue ?? job.queue;
  const id = crypto.randomUUID();
  const validated = await validateJobInput(job, input);
  const anyJob: AnyJob = job as unknown as AnyJob;
  const signal = new AbortController().signal;
  const metadata = captureExecutionMetadata();
  const outcome = await runAttempt(anyJob, validated, {
    id,
    queue,
    attempt: 1,
    logger,
    metadata,
    signal,
  });
  if (outcome.ok) {
    await job.onSuccess?.({
      id,
      queue,
      attempt: 1,
      input: validated,
      logger,
      metadata,
      signal,
      result: outcome.value,
    });
    return outcome.value;
  }
  await emitJobEvent("failed", {
    job: anyJob,
    id,
    queue,
    attempt: 1,
    error: outcome.error,
  });
  await job.onFailure?.({
    id,
    queue,
    attempt: 1,
    input: validated,
    logger,
    metadata,
    error: outcome.error,
    attempts: 1,
    signal,
  });
  throw outcome.error;
}
