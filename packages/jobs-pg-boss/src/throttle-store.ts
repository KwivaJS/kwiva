// Postgres-backed throttle counters on pg-boss's own database handle.
//
// The fixed window is updated in one atomic upsert, so the configured limit is
// the effective limit across every worker sharing the database.

import type { ThrottleStore } from "@kwivajs/jobs";

import type { PgBossLike } from "./engine";
import { createTableBootstrap, requireDatabase } from "./sql";

export interface PgBossThrottleStoreOptions {
  readonly boss: PgBossLike;
}

const DDL = `CREATE TABLE IF NOT EXISTS kwiva_throttle_windows (
  key text PRIMARY KEY,
  count integer NOT NULL,
  reset_at double precision NOT NULL
)`;

const HIT = `INSERT INTO kwiva_throttle_windows (key, count, reset_at)
VALUES ($1, 1, $2)
ON CONFLICT (key) DO UPDATE SET
  count = CASE
    WHEN kwiva_throttle_windows.reset_at <= $3 THEN 1
    ELSE kwiva_throttle_windows.count + 1
  END,
  reset_at = CASE
    WHEN kwiva_throttle_windows.reset_at <= $3 THEN $2
    ELSE kwiva_throttle_windows.reset_at
  END
RETURNING count, reset_at`;

/** Create a shared throttle store backed by pg-boss's connection. */
export function createPgBossThrottleStore(
  options: PgBossThrottleStoreOptions
): ThrottleStore {
  let bootstrap: (() => Promise<void>) | undefined;
  const table = (): Promise<void> => {
    bootstrap ??= createTableBootstrap(requireDatabase(options.boss), DDL);
    return bootstrap();
  };
  const db = (): ReturnType<typeof requireDatabase> =>
    requireDatabase(options.boss);

  return {
    async hit(key, windowMs, now) {
      await table();
      const { rows } = await db().executeSql<{
        count: number;
        reset_at: number;
      }>(HIT, [key, now + windowMs, now]);
      const row = rows[0];
      if (row === undefined) {
        throw new Error("throttle store returned no row");
      }
      return { count: Number(row.count), resetAt: Number(row.reset_at) };
    },
  };
}
