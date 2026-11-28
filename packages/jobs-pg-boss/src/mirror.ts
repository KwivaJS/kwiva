// Internal pg-boss mirror: the synchronous `QueueEngine` surface plus the
// awaited durable operations. Kept separate from the public factory so both
// files stay inside the repository size budget. Nothing here is exported from
// the package barrel — it is an implementation detail of `createPgBossQueue`.

import type { AnyJob, NewJobRecord, QueuedJobRecord } from "@kwiva/jobs";

import type { PgBossLike } from "./engine";

export interface Envelope {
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

export interface MirrorState {
  readonly boss: PgBossLike;
  readonly jobsByKey: Readonly<Record<string, AnyJob>>;
  readonly jobKeys: Map<AnyJob, string>;
  readonly pending: Map<string, QueuedJobRecord>;
  readonly bossIds: Map<string, string>;
  readonly queuesById: Map<string, string>;
  readonly envelopes: Map<string, Envelope>;
  /** Enqueue writes still in flight; awaited before ack/retry/fail. */
  readonly writes: Map<string, Promise<void>>;
  /** Lease expiry (epoch ms) for records claimed through `lease()`. */
  readonly leases: Map<string, number>;
  /** Settled before a fire-and-forget enqueue write completed. */
  readonly cancelled: Set<string>;
}

export interface Mirror {
  enqueue(record: NewJobRecord): QueuedJobRecord;
  due(now: number, queue?: string): QueuedJobRecord[];
  ack(id: string): void;
  failSync(id: string, error: unknown): void;
  has(id: string): boolean;
  size(queue?: string): number;
  pending(): QueuedJobRecord[];
  restore(envelope: Envelope, bossId: string, queue: string, job: AnyJob): void;
  lease(
    queue: string,
    limit: number,
    leaseMs: number
  ): Promise<QueuedJobRecord[]>;
  complete(id: string): Promise<void>;
  retry(id: string, delayMs: number): Promise<void>;
  failAsync(id: string, error: unknown): Promise<void>;
  release(id: string): Promise<void>;
}

export function buildJobIndex(
  jobs: Readonly<Record<string, AnyJob>>
): Map<AnyJob, string> {
  return new Map(Object.entries(jobs).map(([key, job]) => [job, key]));
}

/** Register an enqueue write so durable operations can await its result. */
function trackWrite(
  state: MirrorState,
  id: string,
  write: Promise<void>
): void {
  state.writes.set(id, write);
  const clear = (): void => {
    if (state.writes.get(id) === write) state.writes.delete(id);
  };
  // The legacy synchronous `enqueue` has no error channel; the original
  // promise stays rejected and surfaces through a later durable operation.
  void write.then(clear, clear);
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
  envelope: Envelope
): Promise<void> {
  const id = await state.boss.send(record.queue, envelope, {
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
    state.queuesById.delete(record.id);
  }
}

function forget(state: MirrorState, id: string): void {
  state.pending.delete(id);
  state.bossIds.delete(id);
  state.queuesById.delete(id);
  state.envelopes.delete(id);
  state.leases.delete(id);
  state.cancelled.delete(id);
}

function settleSync(
  state: MirrorState,
  id: string,
  action: (queue: string, bossId: string) => Promise<unknown>
): void {
  const bossId = state.bossIds.get(id);
  const queue = state.queuesById.get(id);
  forget(state, id);
  if (bossId !== undefined && queue !== undefined) {
    void action(queue, bossId);
  } else {
    state.cancelled.add(id);
  }
}

/** Awaited counterpart of `settleSync` used by the durable contract. */
async function settleAsync(
  state: MirrorState,
  id: string,
  action: (queue: string, bossId: string) => Promise<unknown>
): Promise<void> {
  const write = state.writes.get(id);
  if (write !== undefined) await write;
  const bossId = state.bossIds.get(id);
  const queue = state.queuesById.get(id);
  if (bossId === undefined || queue === undefined) {
    forget(state, id);
    return;
  }
  await action(queue, bossId);
  forget(state, id);
}

function restoreRecord(
  state: MirrorState,
  envelope: Envelope,
  bossId: string,
  queue: string,
  job: AnyJob
): QueuedJobRecord {
  const record: QueuedJobRecord = {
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
  };
  state.pending.set(envelope.id, record);
  state.bossIds.set(envelope.id, bossId);
  state.queuesById.set(envelope.id, queue);
  state.envelopes.set(envelope.id, envelope);
  return record;
}

function requireRegistry(state: MirrorState): void {
  if (Object.keys(state.jobsByKey).length === 0) {
    throw new Error(
      "pg-boss lease requires a job registry: pass `jobs` to createPgBossQueue"
    );
  }
}

function assertPositive(value: number, label: string): void {
  if (!Number.isInteger(value) || value < 1) {
    throw new TypeError(`${label} must be a positive integer`);
  }
}

async function leaseRecords(
  state: MirrorState,
  queue: string,
  limit: number,
  leaseMs: number
): Promise<QueuedJobRecord[]> {
  requireRegistry(state);
  assertPositive(limit, "lease limit");
  assertPositive(leaseMs, "lease leaseMs");
  const fetched = await state.boss.fetch(queue, {
    batchSize: limit,
    lockMs: leaseMs,
  });
  const records: QueuedJobRecord[] = [];
  for (const fetchedJob of fetched) {
    if (typeof fetchedJob.data !== "object" || fetchedJob.data === null) {
      throw new Error("pg-boss lease: malformed envelope");
    }
    const envelope = fetchedJob.data as Envelope;
    const definition = state.jobsByKey[envelope.jobKey ?? ""];
    if (definition === undefined) {
      throw new Error(
        `pg-boss lease: no registered job for key "${envelope.jobKey ?? ""}"`
      );
    }
    const record = restoreRecord(
      state,
      envelope,
      fetchedJob.id,
      queue,
      definition
    );
    state.leases.set(record.id, Date.now() + leaseMs);
    records.push(record);
  }
  return records;
}

async function retryRecord(
  state: MirrorState,
  id: string,
  delayMs: number
): Promise<void> {
  if (!Number.isInteger(delayMs) || delayMs < 0) {
    throw new TypeError("retry delayMs must be a non-negative integer");
  }
  const envelope = state.envelopes.get(id);
  const bossId = state.bossIds.get(id);
  const queue = state.queuesById.get(id);
  const record = state.pending.get(id);
  if (
    envelope === undefined ||
    bossId === undefined ||
    queue === undefined ||
    record === undefined
  ) {
    return;
  }
  const write = state.writes.get(id);
  if (write !== undefined) await write;
  await state.boss.deleteJob(queue, bossId);
  const next: QueuedJobRecord = {
    ...record,
    runAt: Math.max(record.runAt, Date.now() + delayMs),
    attempts: record.attempts + 1,
  };
  const nextEnvelope: Envelope = {
    ...envelope,
    runAt: next.runAt,
    attempts: next.attempts,
  };
  forget(state, id);
  const newBossId = await state.boss.send(queue, nextEnvelope, {
    startAfter: new Date(next.runAt),
    priority: next.priority,
  });
  if (newBossId === null) return;
  state.pending.set(next.id, next);
  state.bossIds.set(next.id, newBossId);
  state.queuesById.set(next.id, queue);
  state.envelopes.set(next.id, nextEnvelope);
}

function dueRecords(
  state: MirrorState,
  now: number,
  queue?: string
): QueuedJobRecord[] {
  return [...state.pending.values()]
    .filter(
      (record) =>
        record.runAt <= now && (queue === undefined || record.queue === queue)
    )
    .sort(
      (a, b) =>
        b.priority - a.priority ||
        a.runAt - b.runAt ||
        a.enqueuedAt - b.enqueuedAt
    );
}

/** Build the mirror behind one `createPgBossQueue` instance. */
export function createMirror(
  boss: PgBossLike,
  jobsByKey: Readonly<Record<string, AnyJob>>
): Mirror {
  const state: MirrorState = {
    boss,
    jobsByKey,
    jobKeys: buildJobIndex(jobsByKey),
    pending: new Map(),
    bossIds: new Map(),
    queuesById: new Map(),
    envelopes: new Map(),
    writes: new Map(),
    leases: new Map(),
    cancelled: new Set(),
  };
  return {
    enqueue(record: NewJobRecord): QueuedJobRecord {
      const stored: QueuedJobRecord = {
        ...record,
        id: record.id ?? crypto.randomUUID(),
        priority: record.priority ?? 0,
      };
      const envelope = envelopeOf(stored, state.jobKeys);
      state.pending.set(stored.id, stored);
      state.envelopes.set(stored.id, envelope);
      trackWrite(state, stored.id, persist(state, stored, envelope));
      return stored;
    },
    due: (now, queue) => dueRecords(state, now, queue),
    ack(id: string): void {
      settleSync(state, id, (queue, bossId) => boss.complete(queue, bossId));
    },
    failSync(id: string, error: unknown): void {
      settleSync(state, id, (queue, bossId) =>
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
    ): void => {
      restoreRecord(state, envelope, bossId, queue, job);
    },
    lease: (queue, limit, leaseMs) =>
      leaseRecords(state, queue, limit, leaseMs),
    complete: (id) =>
      settleAsync(state, id, (queue, bossId) => boss.complete(queue, bossId)),
    retry: (id, delayMs) => retryRecord(state, id, delayMs),
    failAsync: (id, error) =>
      settleAsync(state, id, (queue, bossId) =>
        boss.fail(queue, bossId, String(error))
      ),
    release: (id) => retryRecord(state, id, 0),
  };
}
