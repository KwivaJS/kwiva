// Transactional outbox — persist first, publish later (R2b Wave 2).
//
// `enqueueOutbox` validates and appends a record to the configured store.
// When the store is database-backed, call it inside the same transaction as
// the business write (the row commits/rolls back atomically); `drainOutbox`
// is the relay that publishes pending records to the queue and removes them.
// The default memory store keeps the same contract for tests/single process.

import type { AnyJob } from "../job/definition";
import { validateJobInput } from "../job/validation";
import { getDefaultEngine } from "./default";
import { encryptJobInput, getJobCipher } from "./crypto";
import type { JobCipher } from "./crypto";
import type { QueueEngine } from "./engine";

/** One durable outbox row (job input already validated). */
export interface OutboxRecord {
  readonly id: string;
  readonly job: AnyJob;
  readonly input: unknown;
  readonly queue: string;
  readonly runAt: number;
  readonly priority: number;
  readonly enqueuedAt: number;
}

export interface OutboxStore {
  append(record: OutboxRecord): Promise<void> | void;
  pending(limit?: number): Promise<OutboxRecord[]> | OutboxRecord[];
  remove(id: string): Promise<void> | void;
}

export interface MemoryOutboxStore extends OutboxStore {
  size(): number;
  records(): OutboxRecord[];
  clear(): void;
}

/** In-memory outbox (insertion ordered). */
export function createMemoryOutboxStore(): MemoryOutboxStore {
  const records = new Map<string, OutboxRecord>();
  return {
    append(record) {
      records.set(record.id, record);
    },
    pending(limit = Number.POSITIVE_INFINITY) {
      return [...records.values()].slice(0, limit);
    },
    remove(id) {
      records.delete(id);
    },
    size: () => records.size,
    records: () => [...records.values()],
    clear: () => records.clear(),
  };
}

let store: OutboxStore = createMemoryOutboxStore();

/** Swap the outbox store (bootstrap/tests). */
export function setOutboxStore(next: OutboxStore): void {
  store = next;
}

/** Current outbox store. */
export function getOutboxStore(): OutboxStore {
  return store;
}

/** Restore a fresh memory outbox (tests). */
export function resetOutboxStore(): void {
  store = createMemoryOutboxStore();
}

export interface EnqueueOutboxOptions {
  readonly queue?: string;
  readonly delayMs?: number;
  readonly runAt?: number;
  readonly priority?: number;
  readonly now?: () => number;
  readonly encrypted?: boolean;
  readonly store?: OutboxStore;
  /** Cipher override (defaults to the process-global one). */
  readonly cipher?: JobCipher;
}

/** Validate + append to the outbox. Returns the row id. */
export async function enqueueOutbox<TInput>(
  job: AnyJob,
  input: TInput,
  options: EnqueueOutboxOptions = {}
): Promise<string> {
  const validated = await validateJobInput(job, input as never);
  const clock = options.now ?? Date.now;
  const at = clock();
  const encrypted = options.encrypted ?? job.encrypted;
  const cipher = options.cipher ?? getJobCipher();
  if (encrypted && cipher === undefined) {
    throw new Error(
      `job "${job.queue}": encrypted outbox record requires a job cipher`
    );
  }
  const stored = encrypted ? encryptJobInput(validated, cipher!) : validated;
  const queue = options.queue ?? job.queue;
  const runAt = Math.max(at + (options.delayMs ?? 0), options.runAt ?? at);
  const record: OutboxRecord = {
    id: crypto.randomUUID(),
    job,
    input: stored,
    queue,
    runAt,
    priority: options.priority ?? job.priority ?? 0,
    enqueuedAt: at,
  };
  await (options.store ?? store).append(record);
  return record.id;
}

export interface DrainOutboxOptions {
  readonly store?: OutboxStore;
  readonly engine?: QueueEngine;
  readonly limit?: number;
}

export interface DrainOutboxResult {
  readonly published: number;
  readonly remaining: number;
}

/**
 * Publish pending outbox rows to the queue (at-least-once: a crash between
 * enqueue and remove re-publishes; jobs should be idempotent).
 */
export async function drainOutbox(
  options: DrainOutboxOptions = {}
): Promise<DrainOutboxResult> {
  const active = options.store ?? store;
  const engine = options.engine ?? getDefaultEngine();
  const rows = await active.pending(options.limit);
  let published = 0;
  for (const row of rows) {
    await engine.enqueue({
      job: row.job,
      input: row.input,
      queue: row.queue,
      runAt: row.runAt,
      attempts: 0,
      enqueuedAt: row.enqueuedAt,
      priority: row.priority,
      id: row.id,
    });
    await active.remove(row.id);
    published += 1;
  }
  const remaining = (await active.pending()).length;
  return { published, remaining };
}
