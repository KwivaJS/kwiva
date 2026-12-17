// Database-backed outbox driver on pg-boss's own Postgres connection.
//
// Rows live in `kwiva_job_outbox` and are published by `drainOutbox` in the
// jobs runtime. The job DEFINITION is stored by stable registry key (the same
// key the queue envelope uses), never serialized.

import type { AnyJob, OutboxRecord, OutboxStore } from "@kwivajs/jobs";

import type { PgBossLike } from "./engine";
import { createTableBootstrap, requireDatabase } from "./sql";

export interface PgBossOutboxOptions {
  readonly boss: PgBossLike;
  /** Stable key registry: append records the key, pending resolves it. */
  readonly jobs: Readonly<Record<string, AnyJob>>;
}

interface OutboxRow {
  readonly id: string;
  readonly job_key: string;
  readonly input: string | null;
  readonly has_input: boolean;
  readonly queue: string;
  readonly run_at: number;
  readonly priority: number;
  readonly enqueued_at: number;
}

const DDL = `CREATE TABLE IF NOT EXISTS kwiva_job_outbox (
  seq bigserial PRIMARY KEY,
  id text NOT NULL UNIQUE,
  job_key text NOT NULL,
  input text,
  has_input boolean NOT NULL,
  queue text NOT NULL,
  run_at double precision NOT NULL,
  priority double precision NOT NULL,
  enqueued_at double precision NOT NULL
)`;

function decode(
  row: OutboxRow,
  jobs: Readonly<Record<string, AnyJob>>
): OutboxRecord {
  const job = jobs[row.job_key];
  if (job === undefined) {
    throw new Error(`outbox: no registered job for key "${row.job_key}"`);
  }
  return {
    id: row.id,
    job,
    input: row.has_input ? JSON.parse(row.input ?? "null") : undefined,
    queue: row.queue,
    runAt: row.run_at,
    priority: row.priority,
    enqueuedAt: row.enqueued_at,
  };
}

/** Create an outbox store backed by pg-boss's database handle. */
export function createPgBossOutboxStore(
  options: PgBossOutboxOptions
): OutboxStore {
  const jobKeys = new Map(
    Object.entries(options.jobs).map(([key, job]) => [job, key])
  );
  let bootstrap: (() => Promise<void>) | undefined;
  const table = (): Promise<void> => {
    bootstrap ??= createTableBootstrap(requireDatabase(options.boss), DDL);
    return bootstrap();
  };
  const db = (): ReturnType<typeof requireDatabase> =>
    requireDatabase(options.boss);

  return {
    async append(record: OutboxRecord): Promise<void> {
      const key = jobKeys.get(record.job);
      if (key === undefined) {
        throw new Error("outbox: job definition is not in the registry");
      }
      await table();
      await db().executeSql(
        `INSERT INTO kwiva_job_outbox
           (id, job_key, input, has_input, queue, run_at, priority, enqueued_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [
          record.id,
          key,
          record.input === undefined ? null : JSON.stringify(record.input),
          record.input !== undefined,
          record.queue,
          record.runAt,
          record.priority,
          record.enqueuedAt,
        ]
      );
    },
    async pending(limit?: number): Promise<OutboxRecord[]> {
      await table();
      const bounded =
        limit === undefined ? "" : ` LIMIT ${String(Math.max(0, limit))}`;
      const { rows } = await db().executeSql<OutboxRow>(
        `SELECT id, job_key, input, has_input, queue, run_at, priority,
                enqueued_at
           FROM kwiva_job_outbox ORDER BY seq ASC${bounded}`
      );
      return rows.map((row) => decode(row, options.jobs));
    },
    async remove(id: string): Promise<void> {
      await table();
      await db().executeSql("DELETE FROM kwiva_job_outbox WHERE id = $1", [id]);
    },
  };
}
