// Public structural contracts for the pg-boss queue engine.
//
// Kept separate from engine.ts so each file stays inside the size budget;
// app code still imports these through the package index (engine.ts
// re-exports them for internal consumers).

import type { AnyJob, DurableQueueEngine } from "@kwivajs/jobs";
import type { PGliteLike } from "pg-boss";

import type { FetchedJob, JobInsertLike, ListedJob } from "./envelope";
import type { DatabaseLike } from "./sql";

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
  /** Add a job definition to the live envelope registry. */
  registerJob(key: string, job: AnyJob): void;
}
