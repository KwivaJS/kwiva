// PGLite dialect — the only file importing `@electric-sql/pglite` (ADR-0010).
//
// Dev/test database: `dataDir` persists to the filesystem (`./var/pgdata`),
// omitted gives an in-memory instance (tests, one per test file). Instances are
// owned by the caller (the app-owned database handle); no process-global state.

// Documented sync exception: `openPglite` is sync and Bun has no sync mkdir.
import { mkdirSync } from "node:fs";

import { PGlite } from "@electric-sql/pglite";
import { btree_gist } from "@electric-sql/pglite/contrib/btree_gist";
import { citext } from "@electric-sql/pglite/contrib/citext";
import { pg_trgm } from "@electric-sql/pglite/contrib/pg_trgm";
import { Kysely, PGliteDialect } from "kysely";

import type { PgliteExtension } from "./config";

export type { PGlite } from "@electric-sql/pglite";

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
export function createPgliteInstance(
  dataDir?: string,
  extensions?: readonly PgliteExtension[]
): PGlite {
  const registered = contribExtensions(extensions);
  const options = registered !== undefined ? { extensions: registered } : {};
  return dataDir === undefined
    ? new PGlite(options)
    : (mkdirSync(dataDir, { recursive: true }), new PGlite(dataDir, options));
}

/** Kysely over an embedded Postgres (PGLite). Caller owns `destroy()`. */
export function createPgliteDb(
  options: PgliteOptions = {}
): Kysely<Record<string, Record<string, unknown>>> {
  return new Kysely<Record<string, Record<string, unknown>>>({
    dialect: new PGliteDialect({
      pglite: createPgliteInstance(options.dataDir, options.extensions),
    }),
  });
}

/** A Kysely PGLite dialect over an existing instance. */
export function createPgliteDialectFor(pglite: PGlite): PGliteDialect {
  return new PGliteDialect({ pglite });
}

/** A Kysely PGLite dialect (opens its own instance). */
export function createPgliteDialect(
  dataDir?: string,
  extensions?: readonly PgliteExtension[]
): PGliteDialect {
  return createPgliteDialectFor(createPgliteInstance(dataDir, extensions));
}
