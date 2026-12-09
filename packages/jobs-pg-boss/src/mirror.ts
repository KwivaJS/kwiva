// Internal pg-boss mirror: the synchronous `QueueEngine` surface plus the
// awaited durable operations. Kept separate from the public factory so both
// files stay inside the repository size budget. Nothing here is exported from
// the package barrel — it is an implementation detail of `createPgBossQueue`.

import type { AnyJob, NewJobRecord, QueuedJobRecord } from "@kwiva/jobs";

import type { PgBossLike } from "./engine";
import type { Envelope, FetchedJob, MirrorState } from "./mirror-types";

/** A fetched job decoded against the registered job definitions. */
interface DecodedJob {
  readonly envelope: Envelope;
  readonly bossId: string;
  readonly queue: string;
  readonly job: AnyJob;
}

export interface Mirror {
  enqueue(record: NewJobRecord): QueuedJobRecord;
  due(now: number, queue?: string): QueuedJobRecord[];
  ack(id: string): Promise<void>;
  failSync(id: string, error: unknown): Promise<void>;
  has(id: string): boolean;
  size(queue?: string): number;
  pending(): QueuedJobRecord[];
  /** Restore fetched jobs, validating every envelope before mutating state. */
  restoreBatch(
    batches: ReadonlyArray<{
      queue: string;
      fetched: ReadonlyArray<FetchedJob>;
    }>
  ): void;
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

/** Register an enqueue write; a rejection drops the phantom mirror record. */
function trackWrite(
  state: MirrorState,
  id: string,
  write: Promise<void>
): void {
  state.writes.set(id, write);
  const clear = (): void => {
    if (state.writes.get(id) === write) state.writes.delete(id);
  };
  // The legacy synchronous `enqueue` has no error channel: the rejection is
  // retained and surfaced by the next durable operation on this record.
  void write.then(clear, (error: unknown) => {
    clear();
    forget(state, id);
    state.writeErrors.set(id, error);
  });
}

/** Await an enqueue write (or rethrow its retained rejection). */
async function awaitWrite(state: MirrorState, id: string): Promise<void> {
  const write = state.writes.get(id);
  if (write !== undefined) await write;
  const error = state.writeErrors.get(id);
  if (error !== undefined) {
    state.writeErrors.delete(id);
    throw error;
  }
}

/** Mark a promise as handled while still returning it for awaiting callers. */
function supervised(promise: Promise<void>): Promise<void> {
  void promise.catch(() => undefined);
  return promise;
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
    // A null id means pg-boss refused the job: never leave a mirror record
    // claiming it exists.
    throw new Error(`pg-boss send returned no id for queue "${record.queue}"`);
  }
  state.bossIds.set(record.id, id);
  state.queuesById.set(record.id, record.queue);
}

function forget(state: MirrorState, id: string): void {
  state.pending.delete(id);
  state.bossIds.delete(id);
  state.queuesById.delete(id);
  state.envelopes.delete(id);
  state.leases.delete(id);
}

/** Awaited settlement: waits for the enqueue write, then the backend call. */
async function settleAsync(
  state: MirrorState,
  id: string,
  action: (queue: string, bossId: string) => Promise<unknown>
): Promise<void> {
  await awaitWrite(state, id);
  const bossId = state.bossIds.get(id);
  const queue = state.queuesById.get(id);
  if (bossId === undefined || queue === undefined) {
    forget(state, id);
    return;
  }
  await action(queue, bossId);
  forget(state, id);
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

/** Decode one fetched job, throwing on a malformed or unknown envelope. */
function decodeJob(
  state: MirrorState,
  queue: string,
  fetched: FetchedJob
): DecodedJob {
  if (typeof fetched.data !== "object" || fetched.data === null) {
    throw new Error("pg-boss: malformed envelope");
  }
  const envelope = fetched.data as Envelope;
  const definition = state.jobsByKey[envelope.jobKey ?? ""];
  if (definition === undefined) {
    throw new Error(
      `pg-boss: no registered job for key "${envelope.jobKey ?? ""}"`
    );
  }
  return { envelope, bossId: fetched.id, queue, job: definition };
}

/** Decode a whole fetch batch (validation only; no mirror mutation). */
function decodeBatches(
  state: MirrorState,
  batches: ReadonlyArray<{
    queue: string;
    fetched: ReadonlyArray<FetchedJob>;
  }>
): DecodedJob[] {
  const decoded: DecodedJob[] = [];
  for (const { queue, fetched } of batches) {
    for (const item of fetched) decoded.push(decodeJob(state, queue, item));
  }
  return decoded;
}

function restoreRecord(
  state: MirrorState,
  decoded: DecodedJob
): QueuedJobRecord {
  const { envelope, bossId, queue, job } = decoded;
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

/** Validate every fetched envelope, then restore them all. */
function restoreBatches(
  state: MirrorState,
  batches: ReadonlyArray<{
    queue: string;
    fetched: ReadonlyArray<FetchedJob>;
  }>
): QueuedJobRecord[] {
  const decoded = decodeBatches(state, batches);
  return decoded.map((entry) => restoreRecord(state, entry));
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
  const records = restoreBatches(state, [{ queue, fetched }]);
  for (const record of records) {
    state.leases.set(record.id, Date.now() + leaseMs);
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
  await awaitWrite(state, id);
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
  // Publish the replacement first: a crash between the two operations
  // duplicates a job at worst, while delete-then-send could lose it.
  const newBossId = await state.boss.send(queue, nextEnvelope, {
    startAfter: new Date(next.runAt),
    priority: next.priority,
  });
  if (newBossId === null) {
    throw new Error(`pg-boss send returned no id for queue "${queue}"`);
  }
  state.pending.set(id, next);
  state.bossIds.set(id, newBossId);
  state.envelopes.set(id, nextEnvelope);
  await state.boss.deleteJob(queue, bossId);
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
    writeErrors: new Map(),
    leases: new Map(),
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
    ack: (id) =>
      supervised(
        settleAsync(state, id, (queue, bossId) => boss.complete(queue, bossId))
      ),
    failSync: (id, error) =>
      supervised(
        settleAsync(state, id, (queue, bossId) =>
          boss.fail(queue, bossId, String(error))
        )
      ),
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
    restoreBatch(batches): void {
      restoreBatches(state, batches);
    },
    lease: (queue, limit, leaseMs) =>
      leaseRecords(state, queue, limit, leaseMs),
    complete: (id) =>
      settleAsync(state, id, (queue, bossId) => boss.complete(queue, bossId)),
    retry: (id, delayMs) => retryRecord(state, id, delayMs),
    failAsync: (id, error) =>
      supervised(
        settleAsync(state, id, (queue, bossId) =>
          boss.fail(queue, bossId, String(error))
        )
      ),
    release: (id) => retryRecord(state, id, 0),
  };
}
