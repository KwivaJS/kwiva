// PGLite dialect — the only file importing `@electric-sql/pglite` (ADR-0010).
//
// Dev/test database: `dataDir` persists to the filesystem (`./var/pgdata`),
// omitted gives an in-memory instance (tests, one per test file).

// Documented sync exception: `openPglite` is sync and Bun has no sync mkdir.
import { mkdirSync } from "node:fs";

import { PGlite } from "@electric-sql/pglite";
import { btree_gist } from "@electric-sql/pglite/contrib/btree_gist";
import { citext } from "@electric-sql/pglite/contrib/citext";
import { pg_trgm } from "@electric-sql/pglite/contrib/pg_trgm";
import { Kysely, PGliteDialect } from "kysely";

import type { PgliteExtension } from "./config";

/** Contrib extensions PGLite can bundle (registered only when requested). */
const CONTRIB = { citext, btree_gist, pg_trgm } as const;

export interface PgliteOptions {
  /** Filesystem directory for persistence (omit for in-memory). */
  dataDir?: string;
  /** Contrib extensions to register (opt-in; default none). */
  extensions?: readonly PgliteExtension[];
}

function contribExtensions(
  names: readonly PgliteExtension[] | undefined
): Record<string, (typeof CONTRIB)[PgliteExtension]> | undefined {
  if (names === undefined || names.length === 0) return undefined;
  const selected: Record<string, (typeof CONTRIB)[PgliteExtension]> = {};
  for (const name of names) selected[name] = CONTRIB[name];
  return selected;
}

/**
 * Open a PGLite instance. PGLite's NodeFS creates only the leaf directory, so
 * we create parents first — this lets nested paths such as `./var/pgdata`
 * work on first boot (ADR-0010).
 */
let ambient: PGlite | undefined;

function openPglite(
  dataDir?: string,
  extensions?: readonly PgliteExtension[]
): PGlite {
  const registered = contribExtensions(extensions);
  const options = registered !== undefined ? { extensions: registered } : {};
  const instance =
    dataDir === undefined
      ? new PGlite(options)
      : (mkdirSync(dataDir, { recursive: true }), new PGlite(dataDir, options));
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
    dialect: new PGliteDialect({
      pglite: openPglite(options.dataDir, options.extensions),
    }),
  });
}

/** A Kysely PGLite dialect (for `createKysely` adapter selection). */
export function createPgliteDialect(
  dataDir?: string,
  extensions?: readonly PgliteExtension[]
): PGliteDialect {
  return new PGliteDialect({ pglite: openPglite(dataDir, extensions) });
}
