// Shared SQL surface for the pg-boss-backed drivers (outbox, failed jobs).
//
// `PgBoss.getDb()` exposes pg-boss's own database handle; the drivers reuse
// it instead of opening a second connection (no new dependency).

/** The slice of pg-boss's database handle the drivers use. */
export interface DatabaseLike {
  executeSql<T = Record<string, unknown>>(
    text: string,
    values?: unknown[]
  ): Promise<{ rows: T[] }>;
}

/** Resolve pg-boss's database handle or explain why it is unavailable. */
export function requireDatabase(boss: {
  getDb?(): DatabaseLike;
}): DatabaseLike {
  if (boss.getDb === undefined) {
    throw new Error(
      "this driver requires a pg-boss database handle (boss.getDb)"
    );
  }
  return boss.getDb();
}

/**
 * Lazily run a table bootstrap once. A failed bootstrap is not cached, so a
 * later operation can retry it.
 */
export function createTableBootstrap(
  db: DatabaseLike,
  ddl: string
): () => Promise<void> {
  let ready: Promise<void> | undefined;
  return () => {
    ready ??= db.executeSql(ddl).then(
      () => undefined,
      (error: unknown) => {
        ready = undefined;
        throw error;
      }
    );
    return ready;
  };
}
