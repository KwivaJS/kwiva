// Dispatch: enqueue a validated job (M6, batch 6.1).
//
// `dispatch(job, input, opts?)` validates input, then enqueues on the
// default (or given) engine. Returns the record id. The implementation is
// swappable (`setDispatcher`) so `fakeQueue` can record instead.

import {
  afterResponse,
  captureExecutionMetadata,
  currentTransactionId,
  onTransactionCommit,
  onTransactionRollback,
} from "@kwivajs/core";

import { getConnectionPriority, getDefaultEngine } from "../queue/default";
import { encryptJobInput, getJobCipher } from "../queue/crypto";
import type { JobCipher } from "../queue/crypto";
import type { QueueEngine } from "../queue/engine";
import {
  claimUnique,
  jobIdentity,
  releaseUnique,
  uniqueOwner,
} from "../queue/unique";
import type { Job } from "./definition";
import { validateJobInput } from "./validation";

export interface DispatchOptions {
  /** Override the job's queue for this dispatch. */
  readonly queue?: string;
  /** Delay before the job is due (ms from now). */
  readonly delayMs?: number;
  /** Absolute epoch ms when the job is due (past → immediately due). */
  readonly runAt?: number;
  readonly engine?: QueueEngine;
  readonly now?: () => number;
  /**
   * Enqueue only after the ambient transaction commits (default: the job's
   * `afterCommit` flag). Outside a transaction the job enqueues at once.
   * The returned id is pre-generated and honored on commit; on rollback the
   * dispatch is dropped.
   */
  readonly afterCommit?: boolean;
  /**
   * Drain priority for this dispatch (default: the job's `priority`, then
   * the connection priority, then `0`). Higher runs first.
   */
  readonly priority?: number;
  /**
   * Encrypt the validated input at rest (default: the job's `encrypted`
   * flag). Requires `createJobCipher`/`setJobCipher`.
   */
  readonly encrypt?: boolean;
  /** Cipher override for this dispatch (defaults to the global cipher). */
  readonly cipher?: JobCipher;
}

/** Swappable dispatch implementation (the `fakeQueue` seam). */
export type DispatchFn = <TInput>(
  job: Job<TInput>,
  input: TInput,
  opts?: DispatchOptions
) => Promise<string>;

/**
 * Enqueue only after the ambient transaction commits. The id is pre-generated
 * and honored on commit; a rollback drops the dispatch and releases its unique
 * key.
 */
function deferDispatch<TInput>(
  engine: QueueEngine,
  job: Job<TInput>,
  storedInput: unknown,
  queue: string,
  runAt: number,
  at: number,
  priority: number,
  uniqueKey: string | undefined,
  metadata: ReturnType<typeof captureExecutionMetadata>
): string {
  const id = crypto.randomUUID();
  if (uniqueKey !== undefined) claimUnique(uniqueKey, id);
  const record = {
    job,
    input: storedInput,
    queue,
    runAt,
    attempts: 0,
    enqueuedAt: at,
    id,
    metadata,
    ...(uniqueKey !== undefined ? { uniqueKey } : {}),
    priority,
  };
  onTransactionCommit(() => engine.enqueue(record));
  if (uniqueKey !== undefined) {
    onTransactionRollback(() => {
      releaseUnique(uniqueKey, id);
    });
  }
  return id;
}

async function realDispatch<TInput>(
  job: Job<TInput>,
  input: TInput,
  opts: DispatchOptions = {}
): Promise<string> {
  const validated = await validateJobInput(job, input);
  const shouldEncrypt = opts.encrypt ?? job.encrypted;
  const cipher = opts.cipher ?? getJobCipher();
  if (shouldEncrypt && cipher === undefined) {
    throw new Error(
      `job "${job.queue}": encrypted dispatch requires a job cipher`
    );
  }
  const storedInput =
    shouldEncrypt && cipher !== undefined
      ? encryptJobInput(validated, cipher)
      : validated;
  const clock = opts.now ?? Date.now;
  const at = clock();
  // Captured now, from the dispatching boundary: never re-derived in a worker.
  const metadata = captureExecutionMetadata();
  let runAt = at;
  if (opts.delayMs !== undefined) runAt = Math.max(runAt, at + opts.delayMs);
  if (opts.runAt !== undefined) runAt = Math.max(runAt, opts.runAt);
  const engine = opts.engine ?? getDefaultEngine();
  const queue = opts.queue ?? job.queue;
  const priority =
    opts.priority ?? job.priority ?? getConnectionPriority(queue);
  const uniqueKey =
    job.unique === undefined
      ? undefined
      : `job:${jobIdentity(job)}:${queue}:${job.unique.key(validated)}`;
  if (uniqueKey !== undefined) {
    const owner = uniqueOwner(uniqueKey, at);
    if (owner !== undefined && (await engine.has(owner))) return owner;
    if (owner !== undefined) {
      // Settled within its ttl hold (or claimed by a deferred dispatch):
      // drop the duplicate and report the owning id.
      return owner;
    }
  }
  const afterCommit = opts.afterCommit ?? job.afterCommit;
  if (afterCommit && currentTransactionId() !== undefined) {
    // Deferred: pre-generate the id (honored on commit), pre-claim the
    // unique key so twins dedupe against the future record.
    return deferDispatch(
      engine,
      job,
      storedInput,
      queue,
      runAt,
      at,
      priority,
      uniqueKey,
      metadata
    );
  }
  const stored = await engine.enqueue({
    job,
    input: storedInput,
    queue,
    runAt,
    attempts: 0,
    enqueuedAt: at,
    metadata,
    ...(uniqueKey !== undefined ? { uniqueKey } : {}),
    priority,
  });
  if (uniqueKey !== undefined) claimUnique(uniqueKey, stored.id);
  return stored.id;
}

let dispatcher: DispatchFn = realDispatch;

/** Enqueue a validated job. Returns the queue record id. */
export function dispatch<TInput>(
  job: Job<TInput>,
  input: TInput,
  opts?: DispatchOptions
): Promise<string> {
  return dispatcher(job, input, opts);
}

/**
 * Enqueue several inputs of the same job in order. Sequential on purpose:
 * unique keys and after-commit claims stay deterministic. Returns the record
 * ids in input order.
 */
export async function dispatchMany<TInput>(
  job: Job<TInput>,
  inputs: ReadonlyArray<TInput>,
  opts?: DispatchOptions
): Promise<string[]> {
  const ids: string[] = [];
  for (const input of inputs) ids.push(await dispatch(job, input, opts));
  return ids;
}

/**
 * Enqueue after the handler produced its result (HTTP after-response scope;
 * otherwise the next microtask). Returns nothing — the id is not known until
 * the deferred dispatch runs.
 */
export function dispatchAfterResponse<TInput>(
  job: Job<TInput>,
  input: TInput,
  opts?: DispatchOptions
): void {
  afterResponse(async () => {
    await dispatch(job, input, opts);
  });
}

/** Swap the dispatch implementation (used by `fakeQueue`). */
export function setDispatcher(fn: DispatchFn): void {
  dispatcher = fn;
}

/** Restore real dispatch (used by `fakeQueue().restore()`). */
export function resetDispatcher(): void {
  dispatcher = realDispatch;
}
