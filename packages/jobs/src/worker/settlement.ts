// Worker settlement helpers: lease heartbeats plus the terminal ack/fail
// paths (unique-key settlement, failed registry driver, hooks). Split from
// worker.ts to stay inside the file budget; nothing here is exported from the
// package barrel.

import { describeFailure } from "../failed/registry";
import type { QueueEngine, QueuedJobRecord } from "../queue/engine";
import { settleUnique } from "../queue/unique";
import type { WorkerState } from "./worker";

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** Keep a leased record alive while it runs (timer unref'd, cleared on settle). */
export function startHeartbeat(state: WorkerState, id: string): void {
  const { options, engine, logger } = state;
  if (options.heartbeatMs <= 0) return;
  const timer = setInterval(() => {
    void engine
      .heartbeat(id, options.leaseMs)
      .then((alive) => {
        if (!alive) state.lostLeases.add(id);
      })
      .catch((error: unknown) => {
        logger.error("job heartbeat failed", {
          id,
          error: errorMessage(error),
        });
      });
  }, options.heartbeatMs);
  const withUnref = timer as unknown as { unref?: () => void };
  if (typeof withUnref.unref === "function") withUnref.unref();
  state.heartbeats.set(id, timer);
}

/** Stop the heartbeat for `id` (called from the processing `finally`). */
export function stopHeartbeat(state: WorkerState, id: string): void {
  const timer = state.heartbeats.get(id);
  if (timer !== undefined) clearInterval(timer);
  state.heartbeats.delete(id);
}

/** Ack a record through the async contract. */
async function settleAck(engine: QueueEngine, id: string): Promise<void> {
  await engine.ack(id);
}

/** Fail a record through the async contract. */
async function settleFail(
  engine: QueueEngine,
  id: string,
  error: unknown
): Promise<void> {
  await engine.fail(id, error);
}

/** Ack, settle the unique key, count, and fire `onSuccess`. */
export async function settleSuccess(
  state: WorkerState,
  record: QueuedJobRecord,
  value: unknown,
  attempts: number,
  signal: AbortSignal
): Promise<void> {
  const { engine, logger, counts } = state;
  try {
    await settleAck(engine, record.id);
  } catch (error: unknown) {
    logger.error("job settlement failed", {
      queue: record.queue,
      error: errorMessage(error),
    });
  }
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
      ...(record.metadata === undefined ? {} : { metadata: record.metadata }),
      signal,
      result: value,
    });
  } catch (hookErr: unknown) {
    logger.error("job onSuccess hook failed", {
      error: errorMessage(hookErr),
    });
  }
}

/**
 * Settle a terminal outcome: fail the engine (or ack a cancelled batch member),
 * always settle the unique key, then record and fire `onFailure`.
 */
export async function settleFailure(
  state: WorkerState,
  record: QueuedJobRecord,
  error: unknown,
  attempts: number,
  cancelled: boolean,
  signal: AbortSignal
): Promise<void> {
  const { engine, options, logger, counts } = state;
  try {
    if (cancelled) await settleAck(engine, record.id);
    else await settleFail(engine, record.id, error);
  } catch (settleErr: unknown) {
    logger.error("job settlement failed", {
      queue: record.queue,
      error: errorMessage(settleErr),
    });
  }
  if (record.uniqueKey !== undefined) {
    settleUnique(record.uniqueKey, record.id, record.job.unique?.ttlMs);
  }
  counts.processed += 1;
  if (cancelled) {
    logger.info("job cancelled", { queue: record.queue });
    return;
  }
  counts.failed += 1;
  const failure = describeFailure(error);
  try {
    await state.failedRegistry.record({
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
  } catch (registryErr: unknown) {
    logger.error("failed registry write failed", {
      queue: record.queue,
      error: errorMessage(registryErr),
    });
  }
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
      ...(record.metadata === undefined ? {} : { metadata: record.metadata }),
      error,
      attempts,
      signal,
    });
  } catch (hookErr: unknown) {
    logger.error("job onFailure hook failed", {
      error: errorMessage(hookErr),
    });
  }
}

/**
 * A retryable failure: put the record back with its backoff delay and the
 * attempt count that was actually consumed. The worker slot is freed
 * immediately instead of sleeping through the backoff.
 */
export async function settleRetry(
  state: WorkerState,
  record: QueuedJobRecord,
  error: unknown,
  attempts: number,
  delayMs: number
): Promise<void> {
  const { engine, logger } = state;
  try {
    await engine.fail(record.id, error, {
      retryAfterMs: delayMs,
      attempts,
    });
  } catch (retryErr: unknown) {
    // The lease remains until it expires and the record is redelivered.
    logger.error("job retry scheduling failed", {
      queue: record.queue,
      id: record.id,
      error: errorMessage(retryErr),
    });
    return;
  }
  logger.warn("job retry scheduled", {
    queue: record.queue,
    id: record.id,
    attempt: attempts,
    delayMs,
  });
}

/**
 * Aborted work (shutdown or explicit cancel): requeue the record immediately
 * with its attempt count unchanged. It is neither a failure nor a success:
 * no failed-registry entry, no `onFailure`, and the unique key stays claimed
 * because the record is still pending.
 */
export async function settleAborted(
  state: WorkerState,
  record: QueuedJobRecord,
  reason: unknown
): Promise<void> {
  const { engine, logger } = state;
  try {
    await engine.fail(record.id, reason, {
      retryAfterMs: 0,
      attempts: record.attempts,
    });
  } catch (error: unknown) {
    logger.error("aborted job requeue failed", {
      queue: record.queue,
      error: errorMessage(error),
    });
  }
  logger.warn("job aborted; requeued", {
    queue: record.queue,
    id: record.id,
  });
}
