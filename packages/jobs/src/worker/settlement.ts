// Worker settlement helpers: per-engine claims plus the terminal ack/fail
// paths (unique-key settlement, failed registry, hooks). Split from worker.ts
// to stay inside the file budget; nothing here is exported from the barrel.

import { describeFailure, recordFailed } from "../failed/registry";
import { isDurableEngine } from "../queue/durable";
import type { QueueEngine, QueuedJobRecord } from "../queue/engine";
import { settleUnique } from "../queue/unique";
import type { WorkerState } from "./worker";

/**
 * Per-engine in-process claims. Two workers sharing one engine must never run
 * the same record: the first claims it, the second skips it until settlement
 * releases the claim (a durable engine's `lease()` covers cross-process).
 */
const claims = new WeakMap<QueueEngine, Set<string>>();

export function claimRecord(engine: QueueEngine, id: string): boolean {
  let claimed = claims.get(engine);
  if (claimed === undefined) {
    claimed = new Set();
    claims.set(engine, claimed);
  }
  if (claimed.has(id)) return false;
  claimed.add(id);
  return true;
}

export function isClaimed(engine: QueueEngine, id: string): boolean {
  return claims.get(engine)?.has(id) === true;
}

export function releaseRecord(engine: QueueEngine, id: string): void {
  claims.get(engine)?.delete(id);
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** True for promise-like values (durable settlement returns one). */
function isThenable(value: unknown): value is PromiseLike<unknown> {
  return (
    typeof value === "object" &&
    value !== null &&
    typeof (value as { then?: unknown }).then === "function"
  );
}

/** Ack a record, awaiting durable (or unexpectedly thenable) settlement. */
async function settleAck(engine: QueueEngine, id: string): Promise<void> {
  if (isDurableEngine(engine)) {
    await engine.complete(id);
    return;
  }
  const pending: unknown = engine.ack(id);
  if (isThenable(pending)) await pending;
}

/** Fail a record, awaiting durable (or unexpectedly thenable) settlement. */
async function settleFail(
  engine: QueueEngine,
  id: string,
  error: unknown
): Promise<void> {
  if (isDurableEngine(engine)) {
    await engine.fail(id, error);
    return;
  }
  const pending: unknown = engine.fail(id, error);
  if (isThenable(pending)) await pending;
}

/** Ack, settle the unique key, count, and fire `onSuccess`. */
export async function settleSuccess(
  state: WorkerState,
  record: QueuedJobRecord,
  value: unknown,
  attempts: number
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
  cancelled: boolean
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
      error,
      attempts,
    });
  } catch (hookErr: unknown) {
    logger.error("job onFailure hook failed", {
      error: errorMessage(hookErr),
    });
  }
}
