// Postgres-backed SchedulerStore on pg-boss's own database handle.
//
// Claims use a primary key plus ON CONFLICT DO NOTHING, so exactly one
// scheduler process wins a minute slot. Overlap locks are lease rows with an
// expiry, so a crashed holder cannot block forever. Reuses the connection the
// queue already owns (no second pool).

import type { SchedulerStore } from "@kwivajs/jobs";

import type { PgBossLike } from "./engine";
import { createTableBootstrap, requireDatabase } from "./sql";

export interface PgBossSchedulerStoreOptions {
  readonly boss: PgBossLike;
}

const DDL = `CREATE TABLE IF NOT EXISTS kwiva_scheduler_claims (
  task_id text NOT NULL,
  slot bigint NOT NULL,
  claimed_at double precision NOT NULL,
  PRIMARY KEY (task_id, slot)
);
CREATE TABLE IF NOT EXISTS kwiva_scheduler_runs (
  task_id text PRIMARY KEY,
  slot bigint NOT NULL,
  at double precision NOT NULL
);
CREATE TABLE IF NOT EXISTS kwiva_scheduler_locks (
  key text PRIMARY KEY,
  expires_at double precision NOT NULL
)`;

/**
 * Create a multi-instance SchedulerStore backed by pg-boss's Postgres
 * connection. Claims and locks are decided by the database, not by process
 * memory.
 */
export function createPgBossSchedulerStore(
  options: PgBossSchedulerStoreOptions
): SchedulerStore {
  let bootstrap: (() => Promise<void>) | undefined;
  const table = (): Promise<void> => {
    bootstrap ??= createTableBootstrap(requireDatabase(options.boss), DDL);
    return bootstrap();
  };
  const db = (): ReturnType<typeof requireDatabase> =>
    requireDatabase(options.boss);

  return {
    async claim(taskId: string, slot: number): Promise<boolean> {
      await table();
      const { rows } = await db().executeSql<{ task_id: string }>(
        `INSERT INTO kwiva_scheduler_claims (task_id, slot, claimed_at)
         VALUES ($1, $2, $3)
         ON CONFLICT (task_id, slot) DO NOTHING
         RETURNING task_id`,
        [taskId, slot, Date.now()]
      );
      return rows.length > 0;
    },

    async markRun(taskId: string, slot: number, at: number): Promise<void> {
      await table();
      await db().executeSql(
        `INSERT INTO kwiva_scheduler_runs (task_id, slot, at)
         VALUES ($1, $2, $3)
         ON CONFLICT (task_id) DO UPDATE SET slot = excluded.slot, at = excluded.at`,
        [taskId, slot, at]
      );
    },

    async lastRun(taskId: string): Promise<number | undefined> {
      await table();
      const { rows } = await db().executeSql<{ at: number }>(
        "SELECT at FROM kwiva_scheduler_runs WHERE task_id = $1",
        [taskId]
      );
      return rows[0]?.at;
    },

    async tryLock(key: string, ttlMs: number): Promise<boolean> {
      await table();
      const now = Date.now();
      const { rows } = await db().executeSql<{ key: string }>(
        `INSERT INTO kwiva_scheduler_locks (key, expires_at)
         VALUES ($1, $2)
         ON CONFLICT (key) DO UPDATE SET expires_at = excluded.expires_at
         WHERE kwiva_scheduler_locks.expires_at <= $3
         RETURNING key`,
        [key, now + ttlMs, now]
      );
      return rows.length > 0;
    },

    async unlock(key: string): Promise<void> {
      await table();
      await db().executeSql(
        "DELETE FROM kwiva_scheduler_locks WHERE key = $1",
        [key]
      );
    },
  };
}
