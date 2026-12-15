// Envelope codec for jobs stored in pg-boss.
//
// pg-boss persists an opaque data payload; the envelope is the durable
// representation of a `QueuedJobRecord` (the job DEFINITION stays in the
// process registry, referenced by a stable key). No mirror of queue state is
// kept: every read decodes a freshly fetched envelope.

import type { AnyJob, QueuedJobRecord } from "@kwiva/jobs";

/** The data payload stored in pg-boss for one queued record. */
export interface Envelope {
  readonly id: string;
  readonly jobKey: string | undefined;
  /** Job contract version; absent on legacy rows. */
  readonly jobVersion?: number;
  readonly input: unknown;
  readonly queue: string;
  readonly runAt: number;
  readonly attempts: number;
  readonly enqueuedAt: number;
  readonly priority: number;
  readonly uniqueKey?: string;
  readonly metadata?: QueuedJobRecord["metadata"];
}

/** One job fetched from pg-boss. */
export interface FetchedJob {
  readonly id: string;
  readonly data: unknown;
}

/** A job listed by pg-boss metadata queries. */
export interface ListedJob {
  readonly id: string;
  readonly data: unknown;
  readonly state?: string;
  readonly startAfter?: Date;
}

/** The pg-boss `insert` shape the adapter relies on. */
export interface JobInsertLike {
  id?: string;
  data?: object;
  startAfter?: Date;
  priority?: number;
  singletonKey?: string;
}

/** Map job definitions to their stable registry keys. */
export function buildJobIndex(
  jobs: Readonly<Record<string, AnyJob>>
): Map<AnyJob, string> {
  return new Map(Object.entries(jobs).map(([key, job]) => [job, key]));
}

/** Encode a queue record for storage. */
export function envelopeOf(
  record: QueuedJobRecord,
  jobKeys: Map<AnyJob, string>
): Envelope {
  return {
    id: record.id,
    jobKey: jobKeys.get(record.job),
    jobVersion: record.job.version,
    input: record.input,
    queue: record.queue,
    runAt: record.runAt,
    attempts: record.attempts,
    enqueuedAt: record.enqueuedAt,
    priority: record.priority,
    ...(record.uniqueKey === undefined ? {} : { uniqueKey: record.uniqueKey }),
    ...(record.metadata === undefined ? {} : { metadata: record.metadata }),
  };
}

/** Decode and validate one stored payload. */
export function decodeEnvelope(
  data: unknown,
  jobsByKey: Readonly<Record<string, AnyJob>>
): { envelope: Envelope; job: AnyJob } {
  if (typeof data !== "object" || data === null) {
    throw new Error("pg-boss: malformed envelope");
  }
  const envelope = data as Envelope;
  const job = jobsByKey[envelope.jobKey ?? ""];
  if (job === undefined) {
    throw new Error(
      `pg-boss: no registered job for key "${envelope.jobKey ?? ""}"`
    );
  }
  if (envelope.jobVersion !== undefined && envelope.jobVersion !== job.version) {
    throw new Error(
      `pg-boss: job "${envelope.jobKey ?? ""}" version mismatch ` +
        `(envelope v${String(envelope.jobVersion)}, worker v${String(job.version)})`
    );
  }
  return { envelope, job };
}

/** Rebuild a queue record from a decoded envelope. */
export function recordOf(
  envelope: Envelope,
  job: AnyJob,
  leaseExpiresAt?: number
): QueuedJobRecord {
  return {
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
    ...(envelope.metadata === undefined
      ? {}
      : { metadata: envelope.metadata }),
    ...(leaseExpiresAt === undefined ? {} : { leaseExpiresAt }),
  };
}

/** Priority-first, then oldest (matches the memory engine ordering). */
export function byDrainOrder(
  a: QueuedJobRecord,
  b: QueuedJobRecord
): number {
  return (
    b.priority - a.priority || a.runAt - b.runAt || a.enqueuedAt - b.enqueuedAt
  );
}
