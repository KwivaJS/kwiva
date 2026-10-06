// PGLite dialect — the only file importing `@electric-sql/pglite` (ADR-0010).
//
// Dev/test database: `dataDir` persists to the filesystem (`./var/pgdata`),
// omitted gives an in-memory instance (tests, one per test file).

import { PGlite } from "@electric-sql/pglite";
import { Kysely, PGliteDialect } from "kysely";

export interface PgliteOptions {
  /** Filesystem directory for persistence (omit for in-memory). */
  dataDir?: string;
}

/** Kysely over an embedded Postgres (PGLite). Caller owns `destroy()`. */
export function createPgliteDb(
  options: PgliteOptions = {}
): Kysely<Record<string, Record<string, unknown>>> {
  const database =
    options.dataDir !== undefined ? new PGlite(options.dataDir) : new PGlite();
  return new Kysely<Record<string, Record<string, unknown>>>({
    dialect: new PGliteDialect({ pglite: database }),
  });
}

/** A Kysely PGLite dialect (for `createKysely` adapter selection). */
export function createPgliteDialect(dataDir?: string): PGliteDialect {
  const database = dataDir !== undefined ? new PGlite(dataDir) : new PGlite();
  return new PGliteDialect({ pglite: database });
}
