// Queue engine contract (M6, batch 6.1; async-native in Wave 4).
//
// `QueueEngine` is the pluggable contract every driver implements (memory in
// `memory.ts`, pg-boss in `@kwivajs/jobs-pg-boss`). Every operation is async
// natively: there is no synchronous contract with async hidden behind it.
//
// A record is stored once and then *leased*: a worker claims it for a bounded
// time, heartbeats while it runs, and acks/fails it when done. If the worker
// dies, the lease expires and the record becomes runnable again (redelivery),
// with the lost attempt recorded on the record.

import type { ExecutionMetadata } from "@kwivajs/core";

import type { AnyJob } from "../job/definition";

/** A job waiting for (or under) execution. `attempts` counts past tries. */
export interface QueuedJobRecord {
  readonly id: string;
  readonly job: AnyJob;
  readonly input: unknown;
  readonly queue: string;
  /** Epoch ms when the job becomes runnable. */
  readonly runAt: number;
  readonly attempts: number;
  readonly enqueuedAt: number;
  /** Unique-job dedupe key (when the job declares `unique`). */
  readonly uniqueKey?: string;
  /** Drain priority (higher runs first; default `0`). */
  readonly priority: number;
  /** Epoch ms when the current lease expires (absent when unleased). */
  readonly leaseExpiresAt?: number;
  /** Boundary context captured at dispatch (tenant, actor, correlation, trace). */
  readonly metadata?: ExecutionMetadata;
}

/** Shape accepted by `enqueue` (the engine stamps the id). */
export interface NewJobRecord {
  readonly job: AnyJob;
  readonly input: unknown;
  readonly queue: string;
  readonly runAt: number;
  readonly attempts: number;
  readonly enqueuedAt: number;
  /**
   * Pre-generated id (deferred afterCommit dispatch): honored when present,
   * stamped otherwise.
   */
  readonly id?: string;
  readonly uniqueKey?: string;
  readonly priority?: number;
  readonly metadata?: ExecutionMetadata;
}

/** Options for `fail` (worker-driven retry versus terminal failure). */
export interface FailOptions {
  /**
   * Requeue the record after this delay instead of dropping it. The record
   * keeps its id and its lease is released.
   */
  readonly retryAfterMs?: number;
  /** Attempt count stored on the requeued record (default: current + 1). */
  readonly attempts?: number;
}

/**
 * Pluggable queue contract. Implementations own their concurrency safety:
 * `lease` must never hand the same record to two callers at once.
 */
export interface QueueEngine {
  /** Store a record, returning it with its stamped id. */
  enqueue(record: NewJobRecord): Promise<QueuedJobRecord>;
  /**
   * Claim up to `limit` runnable records for `leaseMs` (optionally scoped to
   * `queues`). Claimed records are hidden from other leases until the lease
   * expires or is settled.
   */
  lease(
    queues: ReadonlyArray<string> | undefined,
    limit: number,
    leaseMs: number
  ): Promise<QueuedJobRecord[]>;
  /**
   * Extend a live lease. Returns false when the record is no longer leased
   * (already settled or the lease expired and was redelivered).
   */
  heartbeat(id: string, leaseMs: number): Promise<boolean>;
  /** Drop a record after successful execution. */
  ack(id: string): Promise<void>;
  /**
   * Settle a record after failure. Without `retryAfterMs` the record leaves
   * the queue (the engine keeps the error); with it the record is requeued.
   */
  fail(id: string, error: unknown, options?: FailOptions): Promise<void>;
  /** Runnable, unleased records at `now`, priority-first then oldest. */
  due(now: number, queue?: string): Promise<QueuedJobRecord[]>;
  /** Pending count (leased records included), optionally one named queue. */
  size(queue?: string): Promise<number>;
  /** Drop everything (tests and runtime shutdown). */
  clear(): Promise<void>;
  /** True while the record is still pending (unique-key liveness). */
  has(id: string): Promise<boolean>;
}

/** A terminally failed record kept by the memory engine. */
export interface EngineFailure {
  readonly record: QueuedJobRecord;
  readonly error: unknown;
  readonly failedAt: number;
}
