// PGLite dialect — the only file importing `@electric-sql/pglite` (ADR-0010).
//
// Dev/test database: `dataDir` persists to the filesystem (`./var/pgdata`),
// omitted gives an in-memory instance (tests, one per test file).

// Documented sync exception: `openPglite` is sync and Bun has no sync mkdir.
import { mkdirSync } from "node:fs";

import { PGlite } from "@electric-sql/pglite";
import { Kysely, PGliteDialect } from "kysely";

export interface PgliteOptions {
  /** Filesystem directory for persistence (omit for in-memory). */
  dataDir?: string;
}

/**
 * Open a PGLite instance. PGLite's NodeFS creates only the leaf directory, so
 * we create parents first — this lets nested paths such as `./var/pgdata`
 * work on first boot (ADR-0010).
 */
let ambient: PGlite | undefined;

function openPglite(dataDir?: string): PGlite {
  const instance =
    dataDir === undefined
      ? new PGlite()
      : (mkdirSync(dataDir, { recursive: true }), new PGlite(dataDir));
  ambient = instance;
  return instance;
}

/**
 * The embedded PGLite instance opened by the most recent dialect creation.
 * Lets the durable queue share the app's in-process PostgreSQL (pg-boss's
 * native PGLite adapter); `undefined` when the postgres driver is active.
 */
export function getPglite(): PGlite | undefined {
  return ambient;
}

/** Kysely over an embedded Postgres (PGLite). Caller owns `destroy()`. */
export function createPgliteDb(
  options: PgliteOptions = {}
): Kysely<Record<string, Record<string, unknown>>> {
  return new Kysely<Record<string, Record<string, unknown>>>({
    dialect: new PGliteDialect({ pglite: openPglite(options.dataDir) }),
  });
}

/** A Kysely PGLite dialect (for `createKysely` adapter selection). */
export function createPgliteDialect(dataDir?: string): PGliteDialect {
  return new PGliteDialect({ pglite: openPglite(dataDir) });
}
