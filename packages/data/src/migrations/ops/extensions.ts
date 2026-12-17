// Extension operations — gated on the engine's `pg_available_extensions`.
//
// `CREATE EXTENSION` is transactional on PostgreSQL, so it runs in the schema
// phase. The capability check fails first (with the available list) instead of
// letting Postgres answer with a vague "extension does not exist".

import { KwivaError } from "@kwivajs/core";

import type { OpBuildContext } from "./context";
import { exec, quoteIdent } from "./sql";

export interface CreateExtensionOptions {
  readonly schema?: string;
  /** Default true: `CREATE EXTENSION IF NOT EXISTS`. */
  readonly ifNotExists?: boolean;
}

/** `CREATE EXTENSION` (gated on availability). */
export function createExtension(
  ctx: OpBuildContext,
  name: string,
  options: CreateExtensionOptions = {}
): void {
  if (name === "")
    throw new KwivaError("MIGRATION", "createExtension requires a name");
  const ifNotExists = options.ifNotExists !== false ? "if not exists " : "";
  const schema =
    options.schema !== undefined ? ` schema ${quoteIdent(options.schema)}` : "";
  ctx.queue.push({
    op: `createExtension("${name}")`,
    requires: { minMajor: 9, extensions: [name] },
    run: (opCtx) =>
      exec(
        opCtx.db,
        `create extension ${ifNotExists}${quoteIdent(name)}${schema}`
      ),
  });
}

/** `DROP EXTENSION` (no availability requirement). */
export function dropExtension(
  ctx: OpBuildContext,
  name: string,
  options: { ifExists?: boolean } = {}
): void {
  const ifExists = options.ifExists !== false ? "if exists " : "";
  ctx.queue.push({
    op: `dropExtension("${name}")`,
    run: (opCtx) =>
      exec(opCtx.db, `drop extension ${ifExists}${quoteIdent(name)}`),
  });
}
