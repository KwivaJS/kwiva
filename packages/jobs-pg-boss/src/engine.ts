// pg-boss queue engine. `pg-boss` is sealed in this package; the framework
// only sees the synchronous `QueueEngine` contract. The remote queue is
// mirrored locally: dispatch/workers stay synchronous while sends, acks and
// failures are persisted in the background.

import type {
  AnyJob,
  NewJobRecord,
  QueueEngine,
  QueuedJobRecord,
} from "@kwiva/jobs";
import { PgBoss } from "pg-boss";

/** The slice of pg-boss this engine uses (injectable for tests). */
export interface PgBossLike {
  start(): Promise<unknown>;
  stop(): Promise<void>;
  createQueue(name: string): Promise<unknown>;
  send(
    name: string,
    data: object,
    options?: { startAfter?: Date; priority?: number }
  ): Promise<string | null>;
  fetch(
    name: string,
    options?: { batchSize?: number }
  ): Promise<Array<{ id: string; data: unknown }>>;
  complete(name: string, id: string): Promise<unknown>;
  fail(name: string, id: string, data?: unknown): Promise<unknown>;
  deleteJob(name: string, id: string): Promise<unknown>;
}

export interface PgBossQueueOptions {
  /** Postgres connection string (defaults to `DATABASE_URL`). */
  readonly connectionString?: string;
  /** Inject a boss client (tests); the engine does not stop injected clients. */
  readonly boss?: PgBossLike;
  /** Queues created on `start()` and scanned by `hydrate()` (default `default`). */
  readonly queues?: readonly string[];
  /** Jobs by stable key, needed to rebuild records on `hydrate()`. */
  readonly jobs?: Readonly<Record<string, AnyJob>>;
  /** Fetch batch size per queue during hydration (default 50). */
  readonly batchSize?: number;
}

interface Envelope {
  readonly id: string;
  readonly jobKey: string | undefined;
  readonly input: unknown;
  readonly queue: string;
  readonly runAt: number;
  readonly attempts: number;
  readonly enqueuedAt: number;
  readonly priority: number;
  readonly uniqueKey?: string;
}

interface MirrorState {
  readonly boss: PgBossLike;
  readonly pending: Map<string, QueuedJobRecord>;
  readonly bossIds: Map<string, string>;
  readonly queuesById: Map<string, string>;
  readonly cancelled: Set<string>;
}

interface QueueMirror {
  enqueue(record: NewJobRecord): QueuedJobRecord;
  due(now: number, queue?: string): QueuedJobRecord[];
  ack(id: string): void;
  fail(id: string, error: unknown): void;
  has(id: string): boolean;
  size(queue?: string): number;
  pending(): QueuedJobRecord[];
  restore(envelope: Envelope, bossId: string, queue: string, job: AnyJob): void;
}

function createBoss(options: PgBossQueueOptions): PgBossLike {
  const url = options.connectionString ?? process.env.DATABASE_URL;
  if (url === undefined) {
    throw new Error("pg-boss queue requires connectionString or DATABASE_URL");
  }
  return new PgBoss(url) as unknown as PgBossLike;
}

function buildJobIndex(
  jobs: Readonly<Record<string, AnyJob>>
): Map<AnyJob, string> {
  return new Map(Object.entries(jobs).map(([key, job]) => [job, key]));
}

function envelopeOf(
  record: QueuedJobRecord,
  jobKeys: Map<AnyJob, string>
): Envelope {
  return {
    id: record.id,
    jobKey: jobKeys.get(record.job),
    input: record.input,
    queue: record.queue,
    runAt: record.runAt,
    attempts: record.attempts,
    enqueuedAt: record.enqueuedAt,
    priority: record.priority,
    ...(record.uniqueKey === undefined ? {} : { uniqueKey: record.uniqueKey }),
  };
}

async function persist(
  state: MirrorState,
  record: QueuedJobRecord,
  jobKeys: Map<AnyJob, string>
): Promise<void> {
  const id = await state.boss.send(record.queue, envelopeOf(record, jobKeys), {
    startAfter: new Date(record.runAt),
    priority: record.priority,
  });
  if (id === null) {
    state.pending.delete(record.id);
    return;
  }
  state.bossIds.set(record.id, id);
  state.queuesById.set(record.id, record.queue);
  if (state.cancelled.delete(record.id)) {
    await state.boss.deleteJob(record.queue, id);
    state.bossIds.delete(record.id);
  }
}

function settle(
  state: MirrorState,
  id: string,
  action: (queue: string, bossId: string) => Promise<unknown>
): void {
  state.pending.delete(id);
  const bossId = state.bossIds.get(id);
  const queue = state.queuesById.get(id);
  state.bossIds.delete(id);
  state.queuesById.delete(id);
  if (bossId !== undefined && queue !== undefined) {
    void action(queue, bossId);
  } else {
    state.cancelled.add(id);
  }
}

function restoreRecord(
  state: MirrorState,
  envelope: Envelope,
  bossId: string,
  queue: string,
  job: AnyJob
): void {
  state.pending.set(envelope.id, {
    id: envelope.id,
    job,
    input: envelope.input,
    queue: envelope.queue,
    runAt: envelope.runAt,
    attempts: envelope.attempts,
    enqueuedAt: envelope.enqueuedAt,
    priority: envelope.priority,
    ...(envelope.uniqueKey === undefined
      ? {}
      : { uniqueKey: envelope.uniqueKey }),
  });
  state.bossIds.set(envelope.id, bossId);
  state.queuesById.set(envelope.id, queue);
}

function createMirror(
  boss: PgBossLike,
  jobKeys: Map<AnyJob, string>
): QueueMirror {
  const state: MirrorState = {
    boss,
    pending: new Map(),
    bossIds: new Map(),
    queuesById: new Map(),
    cancelled: new Set(),
  };
  return {
    enqueue(record: NewJobRecord): QueuedJobRecord {
      const stored: QueuedJobRecord = {
        ...record,
        id: record.id ?? crypto.randomUUID(),
        priority: record.priority ?? 0,
      };
      state.pending.set(stored.id, stored);
      void persist(state, stored, jobKeys);
      return stored;
    },
    due(now: number, queue?: string): QueuedJobRecord[] {
      return [...state.pending.values()]
        .filter(
          (record) =>
            record.runAt <= now &&
            (queue === undefined || record.queue === queue)
        )
        .sort(
          (a, b) =>
            b.priority - a.priority ||
            a.runAt - b.runAt ||
            a.enqueuedAt - b.enqueuedAt
        );
    },
    ack(id: string): void {
      settle(state, id, (queue, bossId) => boss.complete(queue, bossId));
    },
    fail(id: string, error: unknown): void {
      settle(state, id, (queue, bossId) =>
        boss.fail(queue, bossId, String(error))
      );
    },
    has(id: string): boolean {
      return state.pending.has(id);
    },
    size(queue?: string): number {
      if (queue === undefined) return state.pending.size;
      let count = 0;
      for (const record of state.pending.values()) {
        if (record.queue === queue) count += 1;
      }
      return count;
    },
    pending(): QueuedJobRecord[] {
      return [...state.pending.values()];
    },
    restore: (
      envelope: Envelope,
      bossId: string,
      queue: string,
      job: AnyJob
    ): void => restoreRecord(state, envelope, bossId, queue, job),
  };
}

export interface PgBossQueue extends QueueEngine {
  /** Start pg-boss and create the configured queues. */
  start(): Promise<void>;
  /** Pull locked jobs from pg-boss into the local mirror. */
  hydrate(): Promise<void>;
  /** Stop pg-boss (injected clients are left running). */
  stop(): Promise<void>;
  /** Local pending records (introspection/tests). */
  pending(): QueuedJobRecord[];
}

/** Create a durable QueueEngine backed by pg-boss. */
export function definePgBossQueue(
  options: PgBossQueueOptions = {}
): PgBossQueue {
  const boss = options.boss ?? createBoss(options);
  const queues = options.queues ?? ["default"];
  const jobsByKey = options.jobs ?? {};
  const batchSize = options.batchSize ?? 50;
  const ownsBoss = options.boss === undefined;
  const jobKeys = buildJobIndex(jobsByKey);
  const mirror = createMirror(boss, jobKeys);

  return {
    enqueue: mirror.enqueue,
    due: mirror.due,
    ack: mirror.ack,
    fail: mirror.fail,
    has: mirror.has,
    size: mirror.size,
    pending: mirror.pending,
    async start(): Promise<void> {
      await boss.start();
      for (const queue of queues) await boss.createQueue(queue);
    },
    async hydrate(): Promise<void> {
      for (const queue of queues) {
        const fetched = await boss.fetch(queue, { batchSize });
        for (const job of fetched) {
          const envelope = job.data as Envelope;
          const definition = jobsByKey[envelope.jobKey ?? ""];
          if (definition !== undefined) {
            mirror.restore(envelope, job.id, queue, definition);
          }
        }
      }
    },
    async stop(): Promise<void> {
      if (ownsBoss) await boss.stop();
    },
  };
}
