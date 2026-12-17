// Database-backed failed-job registry on pg-boss's own Postgres connection.
//
// Terminal failures are rows in `kwiva_failed_jobs` (not process memory), so
// operators can list/prune/retry them across restarts. Job definitions are
// stored by stable registry key, never serialized.

import type { AnyJob, FailedJob, FailedRegistry } from "@kwivajs/jobs";

import type { PgBossLike } from "./engine";
import { createTableBootstrap, requireDatabase } from "./sql";

export interface PgBossFailedRegistryOptions {
  readonly boss: PgBossLike;
  /** Stable key registry used to restore `FailedJob.job`. */
  readonly jobs?: Readonly<Record<string, AnyJob>>;
}

interface FailedRow {
  readonly id: string;
  readonly queue: string;
  readonly attempts: number;
  readonly input: string | null;
  readonly has_input: boolean;
  readonly job_key: string | null;
  readonly error: string;
  readonly error_code: string | null;
  readonly failed_at: number;
}

const DDL = `CREATE TABLE IF NOT EXISTS kwiva_failed_jobs (
  seq bigserial PRIMARY KEY,
  id text NOT NULL,
  queue text NOT NULL,
  attempts integer NOT NULL,
  input text,
  has_input boolean NOT NULL,
  job_key text,
  error text NOT NULL,
  error_code text,
  failed_at double precision NOT NULL
)`;

const COLUMNS = `id, queue, attempts, input, has_input, job_key, error,
                 error_code, failed_at`;

function decode(
  row: FailedRow,
  jobs: Readonly<Record<string, AnyJob>>
): FailedJob {
  const job = row.job_key === null ? undefined : jobs[row.job_key];
  if (row.job_key !== null && job === undefined) {
    throw new Error(`failed registry: no registered job for "${row.job_key}"`);
  }
  return {
    id: row.id,
    queue: row.queue,
    attempts: row.attempts,
    input: row.has_input ? JSON.parse(row.input ?? "null") : undefined,
    ...(job === undefined ? {} : { job }),
    error: row.error,
    ...(row.error_code === null ? {} : { errorCode: row.error_code }),
    failedAt: row.failed_at,
  };
}

/** Create a failed-job registry backed by pg-boss's database handle. */
export function createPgBossFailedRegistry(
  options: PgBossFailedRegistryOptions
): FailedRegistry {
  const jobs = options.jobs ?? {};
  const jobKeys = new Map(Object.entries(jobs).map(([key, job]) => [job, key]));
  let bootstrap: (() => Promise<void>) | undefined;
  const table = (): Promise<void> => {
    bootstrap ??= createTableBootstrap(requireDatabase(options.boss), DDL);
    return bootstrap();
  };
  const db = (): ReturnType<typeof requireDatabase> =>
    requireDatabase(options.boss);

  return {
    async record(failure: FailedJob): Promise<FailedJob> {
      await table();
      const key = failure.job === undefined ? null : jobKeys.get(failure.job);
      if (failure.job !== undefined && key === undefined) {
        throw new Error(
          "failed registry: job definition is not in the registry"
        );
      }
      await db().executeSql(
        `INSERT INTO kwiva_failed_jobs
           (id, queue, attempts, input, has_input, job_key, error, error_code,
            failed_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
        [
          failure.id,
          failure.queue,
          failure.attempts,
          failure.input === undefined ? null : JSON.stringify(failure.input),
          failure.input !== undefined,
          key,
          failure.error,
          failure.errorCode ?? null,
          failure.failedAt,
        ]
      );
      return failure;
    },
    async list(): Promise<FailedJob[]> {
      await table();
      const { rows } = await db().executeSql<FailedRow>(
        `SELECT ${COLUMNS} FROM kwiva_failed_jobs ORDER BY seq ASC`
      );
      return rows.map((row) => decode(row, jobs));
    },
    async remove(id: string): Promise<FailedJob | undefined> {
      await table();
      const { rows } = await db().executeSql<FailedRow>(
        `DELETE FROM kwiva_failed_jobs
          WHERE seq = (SELECT seq FROM kwiva_failed_jobs
                        WHERE id = $1 ORDER BY seq ASC LIMIT 1)
          RETURNING ${COLUMNS}`,
        [id]
      );
      const [row] = rows;
      return row === undefined ? undefined : decode(row, jobs);
    },
    async prune(
      olderThanMs: number,
      now: number = Date.now()
    ): Promise<number> {
      await table();
      const { rows } = await db().executeSql<{ seq: string }>(
        `DELETE FROM kwiva_failed_jobs WHERE failed_at <= $1 RETURNING seq`,
        [now - olderThanMs]
      );
      return rows.length;
    },
    async clear(): Promise<void> {
      await table();
      await db().executeSql("DELETE FROM kwiva_failed_jobs");
    },
  };
}
