// Shared pg-boss mirror types (mirror.ts holds the behavior). Kept in their
// own file so both stay inside the repository size budget.

import type { AnyJob, QueuedJobRecord } from "@kwiva/jobs";

import type { PgBossLike } from "./engine";

/** The data payload stored in pg-boss for one queued record. */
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

/** One job fetched from pg-boss (validated before the mirror mutates). */
export interface FetchedJob {
  readonly id: string;
  readonly data: unknown;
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
  /** Rejections from settled enqueue writes, surfaced by the next operation. */
  readonly writeErrors: Map<string, unknown>;
  /** Lease expiry (epoch ms) for records claimed through `lease()`. */
  readonly leases: Map<string, number>;
}
