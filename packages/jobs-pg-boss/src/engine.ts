// pg-boss queue engine (Wave 4): the async `QueueEngine` contract directly.
//
// No local mirror: pg-boss is the queue. Our record id is the pg-boss job id
// (`insert` accepts it), so settlement addresses the same row. A small
// id→queue routing map is kept for ack/fail/heartbeat (those calls only get an
// id); it is a handle, not a copy of job state, and is repopulated by `lease`
// after a restart.

import type {
  AnyJob,
  DurableQueueEngine,
  FailOptions,
  NewJobRecord,
  QueuedJobRecord,
} from "@kwiva/jobs";

import {
  byDrainOrder,
  buildJobIndex,
  decodeEnvelope,
  envelopeOf,
  recordOf,
} from "./envelope";
import type { Envelope, FetchedJob, JobInsertLike, ListedJob } from "./envelope";
import type { DatabaseLike } from "./sql";

import { PgBoss, fromPglite } from "pg-boss";
import type { PGliteLike } from "pg-boss";

export type { PGliteLike };

/** The slice of pg-boss this engine uses (injectable for tests). */
export interface PgBossLike {
  start(): Promise<unknown>;
  stop(): Promise<void>;
  createQueue(name: string): Promise<unknown>;
  insert(
    name: string,
    jobs: ReadonlyArray<JobInsertLike>,
    options?: object
  ): Promise<string[] | null>;
  fetch(
    name: string,
    options?: { batchSize?: number; lockMs?: number }
  ): Promise<FetchedJob[]>;
  complete(name: string, id: string): Promise<unknown>;
  fail(name: string, id: string, data?: unknown): Promise<unknown>;
  deleteJob(name: string, id: string): Promise<unknown>;
  /** Extends an active job's lock (lease heartbeat). */
  touch?(name: string, id: string): Promise<{ affected?: number }>;
  /** Partial edit of a queued job (retry rescheduling). */
  update?(
    name: string,
    data: object | null,
    options?: { id?: string; startAfter?: Date; priority?: number }
  ): Promise<unknown>;
  /** Requeue a failed job. */
  retry?(name: string, id: string): Promise<unknown>;
  /** Metadata query used by due/size/has. */
  findJobs?(
    name: string,
    options?: { id?: string; key?: string; queued?: boolean; limit?: number }
  ): Promise<ListedJob[]>;
  /** Remove every job in a queue (clear). */
  deleteAllJobs?(name?: string): Promise<number | null>;
  /** pg-boss's own database handle (outbox / failed registry drivers). */
  getDb?(): DatabaseLike;
  /** Optional live readiness probe used by `health()` when present. */
  health?(): Promise<boolean>;
}

export interface PgBossQueueOptions {
  /** Postgres connection string (defaults to `DATABASE_URL`). */
  readonly connectionString?: string;
  /** Embedded PGLite instance; selects pg-boss's in-process adapter. */
  readonly pglite?: PGliteLike;
  /** Inject a boss client (tests); the engine does not stop injected clients. */
  readonly boss?: PgBossLike;
  /** Queues created on `start()` (default `default`). */
  readonly queues?: readonly string[];
  /** Jobs by stable key, needed to rebuild records from stored envelopes. */
  readonly jobs?: Readonly<Record<string, AnyJob>>;
}

/** Durable pg-boss-backed queue engine. */
export interface PgBossQueue extends DurableQueueEngine {
  /** The underlying pg-boss client (sealed by this package). */
  readonly boss: PgBossLike;
  /**
   * Add a job definition to the live envelope registry. Needed when durable
   * jobs are discovered after the engine was created (for example queued
   * event listeners mounted during boot).
   */
  registerJob(key: string, job: AnyJob): void;
}

interface BossState {
  readonly boss: PgBossLike;
  readonly queues: readonly string[];
  /** Live registry: listener jobs can be added after creation. */
  jobsByKey: Record<string, AnyJob>;
  readonly jobKeys: Map<AnyJob, string>;
  readonly active: Map<string, string>;
}

function createBoss(options: PgBossQueueOptions): PgBossLike {
  if (options.pglite !== undefined) {
    return new PgBoss({
      db: fromPglite(options.pglite),
      backend: "pglite",
    }) as unknown as PgBossLike;
  }
  const url = options.connectionString ?? process.env.DATABASE_URL;
  if (url === undefined) {
    throw new Error(
      "pg-boss queue requires pglite, connectionString or DATABASE_URL"
    );
  }
  return new PgBoss(url) as unknown as PgBossLike;
}

function assertPositive(value: number, label: string): void {
  if (!Number.isInteger(value) || value < 1) {
    throw new TypeError(`${label} must be a positive integer`);
  }
}

function requireRegistry(state: BossState): void {
  if (Object.keys(state.jobsByKey).length === 0) {
    throw new Error(
      "pg-boss lease requires a job registry: pass `jobs` to createPgBossQueue"
    );
  }
}

function requireBoss<K extends keyof PgBossLike>(
  state: BossState,
  method: K
): NonNullable<PgBossLike[K]> {
  const found = state.boss[method];
  if (found === undefined) {
    throw new Error(`pg-boss engine requires ${String(method)}()`);
  }
  return found as NonNullable<PgBossLike[K]>;
}

async function listJobs(
  state: BossState,
  queue: string,
  options: { id?: string; key?: string; queued?: boolean; limit?: number } = {}
): Promise<ListedJob[]> {
  const findJobs = requireBoss(state, "findJobs") as NonNullable<
    PgBossLike["findJobs"]
  >;
  return await findJobs.call(state.boss, queue, {
    limit: 100_000,
    ...options,
  });
}

function targetQueues(
  state: BossState,
  queues: ReadonlyArray<string> | undefined
): ReadonlyArray<string> {
  return queues ?? state.queues;
}

async function findByKey(
  state: BossState,
  queue: string,
  key: string
): Promise<QueuedJobRecord | undefined> {
  const [found] = await listJobs(state, queue, { key, limit: 1 });
  if (found === undefined) return undefined;
  const { envelope, job } = decodeEnvelope(found.data, state.jobsByKey);
  return recordOf(envelope, job);
}

async function enqueueJob(
  state: BossState,
  record: NewJobRecord
): Promise<QueuedJobRecord> {
  const stored: QueuedJobRecord = {
    ...record,
    id: record.id ?? crypto.randomUUID(),
    priority: record.priority ?? 0,
  };
  const envelope = envelopeOf(stored, state.jobKeys);
  const inserted = await state.boss.insert(stored.queue, [
    {
      id: stored.id,
      data: envelope,
      startAfter: new Date(stored.runAt),
      priority: stored.priority,
      ...(stored.uniqueKey === undefined
        ? {}
        : { singletonKey: stored.uniqueKey }),
    },
  ]);
  if (inserted === null || inserted.length === 0) {
    const existing =
      stored.uniqueKey === undefined
        ? undefined
        : await findByKey(state, stored.queue, stored.uniqueKey);
    if (existing !== undefined) return existing;
    throw new Error(`pg-boss insert returned no id for queue "${stored.queue}"`);
  }
  state.active.set(stored.id, stored.queue);
  return stored;
}

async function leaseJobs(
  state: BossState,
  queues: ReadonlyArray<string> | undefined,
  limit: number,
  leaseMs: number
): Promise<QueuedJobRecord[]> {
  requireRegistry(state);
  assertPositive(limit, "lease limit");
  assertPositive(leaseMs, "lease leaseMs");
  const batches: Array<{ queue: string; fetched: FetchedJob[] }> = [];
  let remaining = limit;
  for (const queue of targetQueues(state, queues)) {
    if (remaining <= 0) break;
    const fetched = await state.boss.fetch(queue, {
      batchSize: remaining,
      lockMs: leaseMs,
    });
    batches.push({ queue, fetched });
    remaining -= fetched.length;
  }
  // Decode (and validate) every fetched job before registering any handle.
  const decoded = batches.flatMap(({ queue, fetched }) =>
    fetched.map((item) => {
      const { envelope, job } = decodeEnvelope(item.data, state.jobsByKey);
      return { envelope, job, queue };
    })
  );
  const leaseExpiresAt = Date.now() + leaseMs;
  for (const entry of decoded) {
    state.active.set(entry.envelope.id, entry.queue);
  }
  return decoded.map((entry) =>
    recordOf(entry.envelope, entry.job, leaseExpiresAt)
  );
}

async function heartbeatJob(
  state: BossState,
  id: string,
  leaseMs: number
): Promise<boolean> {
  assertPositive(leaseMs, "heartbeat leaseMs");
  const queue = state.active.get(id);
  if (queue === undefined) return false;
  if (state.boss.touch === undefined) return true;
  const response = await state.boss.touch(queue, id);
  const affected = response?.affected;
  return affected === undefined || affected > 0;
}

async function ackJob(state: BossState, id: string): Promise<void> {
  const queue = state.active.get(id);
  if (queue === undefined) return;
  await state.boss.complete(queue, id);
  state.active.delete(id);
}

async function failJob(
  state: BossState,
  id: string,
  error: unknown,
  options: FailOptions = {}
): Promise<void> {
  const queue = state.active.get(id);
  if (queue === undefined) return;
  if (options.retryAfterMs === undefined) {
    await state.boss.fail(queue, id, String(error));
    state.active.delete(id);
    return;
  }
  const delay = options.retryAfterMs;
  if (!Number.isInteger(delay) || delay < 0) {
    throw new TypeError("fail retryAfterMs must be a non-negative integer");
  }
  const update = requireBoss(state, "update");
  const retry = requireBoss(state, "retry");
  await state.boss.fail(queue, id, String(error));
  const [existing] = await listJobs(state, queue, { id, limit: 1 });
  if (existing === undefined) {
    state.active.delete(id);
    return;
  }
  const { envelope } = decodeEnvelope(existing.data, state.jobsByKey);
  const next: Envelope = {
    ...envelope,
    attempts: options.attempts ?? envelope.attempts + 1,
    runAt: Date.now() + delay,
  };
  await update.call(state.boss, queue, next, {
    id,
    startAfter: new Date(next.runAt),
    priority: next.priority,
  });
  await retry.call(state.boss, queue, id);
  state.active.delete(id);
}

async function dueJobs(
  state: BossState,
  now: number,
  queue?: string
): Promise<QueuedJobRecord[]> {
  const records: QueuedJobRecord[] = [];
  for (const target of queue === undefined ? state.queues : [queue]) {
    for (const listed of await listJobs(state, target, { queued: true })) {
      const { envelope, job } = decodeEnvelope(listed.data, state.jobsByKey);
      if (envelope.runAt <= now) records.push(recordOf(envelope, job));
    }
  }
  return records.sort(byDrainOrder);
}

async function countJobs(state: BossState, queue?: string): Promise<number> {
  let count = 0;
  for (const target of queue === undefined ? state.queues : [queue]) {
    const jobs = await listJobs(state, target, { queued: true });
    count += jobs.length;
  }
  return count;
}

async function hasJob(state: BossState, id: string): Promise<boolean> {
  if (state.active.has(id)) return true;
  const settled = new Set(["completed", "failed", "cancelled"]);
  for (const queue of state.queues) {
    const [found] = await listJobs(state, queue, { id, limit: 1 });
    if (found === undefined) continue;
    if (found.state === undefined || !settled.has(found.state)) return true;
  }
  return false;
}

async function clearJobs(state: BossState): Promise<void> {
  const remove = requireBoss(state, "deleteAllJobs");
  for (const queue of state.queues) await remove.call(state.boss, queue);
  state.active.clear();
}

async function probeHealth(state: BossState): Promise<boolean> {
  if (state.boss.getDb === undefined) return true;
  await state.boss.getDb().executeSql("select 1");
  return true;
}

/** Create a durable async QueueEngine backed by pg-boss. */
export function createPgBossQueue(
  options: PgBossQueueOptions = {}
): PgBossQueue {
  const boss = options.boss ?? createBoss(options);
  const ownsBoss = options.boss === undefined;
  const state: BossState = {
    boss,
    queues: options.queues ?? ["default"],
    jobsByKey: { ...(options.jobs ?? {}) },
    jobKeys: buildJobIndex(options.jobs ?? {}),
    active: new Map(),
  };
  let running = false;
  return {
    boss,
    registerJob(key: string, job: AnyJob): void {
      state.jobsByKey[key] = job;
      state.jobKeys.set(job, key);
    },
    enqueue: (record) => enqueueJob(state, record),
    lease: (queues, limit, leaseMs) => leaseJobs(state, queues, limit, leaseMs),
    heartbeat: (id, leaseMs) => heartbeatJob(state, id, leaseMs),
    ack: (id) => ackJob(state, id),
    fail: (id, error, failOptions) => failJob(state, id, error, failOptions),
    due: (now, queue) => dueJobs(state, now, queue),
    size: (queue) => countJobs(state, queue),
    clear: () => clearJobs(state),
    has: (id) => hasJob(state, id),
    async start(): Promise<void> {
      await boss.start();
      for (const queue of state.queues) await boss.createQueue(queue);
      running = true;
    },
    async stop(): Promise<void> {
      if (ownsBoss) await boss.stop();
      running = false;
      state.active.clear();
    },
    async health(): Promise<boolean> {
      if (!running) return false;
      if (boss.health !== undefined) return await boss.health();
      return await probeHealth(state);
    },
  };
}
