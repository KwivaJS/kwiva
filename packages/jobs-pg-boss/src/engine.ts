// pg-boss queue engine. `pg-boss` is sealed in this package; the framework
// only sees the synchronous `QueueEngine` contract by default. A provider may
// also use the additive `DurableQueueEngine` view for lifecycle, leases and
// crash recovery; both surfaces are satisfied by the same object.

import type { AnyJob, DurableQueueEngine, QueuedJobRecord } from "@kwiva/jobs";
import { PgBoss } from "pg-boss";
import { fromPglite, type PGliteLike } from "pg-boss/dist/adapters/index.js";

import { createMirror, type Envelope } from "./mirror";

/** Embedded PostgreSQL surface needed by pg-boss's PGLite adapter. */
export type { PGliteLike };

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
    options?: { batchSize?: number; lockMs?: number }
  ): Promise<Array<{ id: string; data: unknown }>>;
  complete(name: string, id: string): Promise<unknown>;
  fail(name: string, id: string, data?: unknown): Promise<unknown>;
  deleteJob(name: string, id: string): Promise<unknown>;
  /** Optional live readiness probe used by `health()` when present. */
  health?(): Promise<boolean>;
}

export interface PgBossQueueOptions {
  /** Postgres connection string (defaults to `DATABASE_URL`). */
  readonly connectionString?: string;
  /** Embedded PGLite instance; selects pg-boss's native in-process adapter. */
  readonly pglite?: PGliteLike;
  /** Inject a boss client (tests); the engine does not stop injected clients. */
  readonly boss?: PgBossLike;
  /** Queues created on `start()` and scanned by `hydrate()` (default `default`). */
  readonly queues?: readonly string[];
  /** Jobs by stable key, needed to rebuild records on `hydrate()`/`lease()`. */
  readonly jobs?: Readonly<Record<string, AnyJob>>;
  /** Fetch batch size per queue during hydration (default 50). */
  readonly batchSize?: number;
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

/** Durable queue engine with the local mirror used by synchronous callers. */
export interface PgBossQueue extends DurableQueueEngine {
  /** Pull locked jobs from pg-boss into the local mirror. */
  hydrate(): Promise<void>;
  /** Local pending records (introspection/tests). */
  pending(): QueuedJobRecord[];
}

/** Create a durable QueueEngine backed by pg-boss. */
export function createPgBossQueue(
  options: PgBossQueueOptions = {}
): PgBossQueue {
  const boss = options.boss ?? createBoss(options);
  const queues = options.queues ?? ["default"];
  const jobsByKey = options.jobs ?? {};
  const batchSize = options.batchSize ?? 50;
  const ownsBoss = options.boss === undefined;
  const mirror = createMirror(boss, jobsByKey);
  let running = false;

  return {
    enqueue: mirror.enqueue,
    due: mirror.due,
    ack: mirror.ack,
    fail: mirror.failAsync,
    has: mirror.has,
    size: mirror.size,
    pending: mirror.pending,
    lease: mirror.lease,
    complete: mirror.complete,
    retry: mirror.retry,
    release: mirror.release,
    async start(): Promise<void> {
      await boss.start();
      for (const queue of queues) await boss.createQueue(queue);
      running = true;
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
      running = false;
    },
    async health(): Promise<boolean> {
      if (!running) return false;
      if (boss.health === undefined) return true;
      return await boss.health();
    },
  };
}
