// View + materialized-view operations.
//
// The `as <query>` body is developer SQL (passed through verbatim). Refreshes
// with `CONCURRENTLY` run after the migration transaction commits.

import { KwivaError } from "@kwivajs/core";

import type { QueueEntry } from "../phases";
import type { OpBuildContext } from "./context";
import { exec, quoteIdent } from "./sql";

export interface ViewOptions {
  /** `CREATE OR REPLACE VIEW` (ignored for materialized views). */
  readonly orReplace?: boolean;
  readonly materialized?: boolean;
  /** For materialized views: `WITH [NO] DATA` (default data). */
  readonly withData?: boolean;
  readonly ifNotExists?: boolean;
}

function createViewSql(
  name: string,
  query: string,
  options: ViewOptions
): string {
  const ifNotExists = options.ifNotExists === true ? "if not exists " : "";
  const body = ` as ${query}`;
  if (options.materialized === true) {
    const data = options.withData === false ? " with no data" : "";
    return `create materialized view ${ifNotExists}${quoteIdent(name)}${body}${data}`;
  }
  const orReplace = options.orReplace === true ? "or replace " : "";
  return `create ${orReplace}view ${ifNotExists}${quoteIdent(name)}${body}`;
}

/** `CREATE [MATERIALIZED] VIEW`. */
export function createView(
  ctx: OpBuildContext,
  name: string,
  query: string,
  options: ViewOptions = {}
): void {
  if (query.trim() === "")
    throw new KwivaError("MIGRATION", `createView("${name}") needs a query`);
  ctx.queue.push({
    op: `createView("${name}")`,
    requires: { minMajor: 9 },
    run: (opCtx) => exec(opCtx.db, createViewSql(name, query, options)),
  });
}

/** `REFRESH MATERIALIZED VIEW [CONCURRENTLY]`. */
export function refreshMaterializedView(
  ctx: OpBuildContext,
  name: string,
  options: { concurrently?: boolean } = {}
): void {
  const concurrently = options.concurrently === true;
  if (concurrently) {
    const entry: QueueEntry = {
      op: `refreshMaterializedView("${name}")`,
      requires: { minMajor: 9 },
      run: (opCtx) =>
        exec(
          opCtx.db,
          `refresh materialized view concurrently ${quoteIdent(name)}`
        ),
      fallback: (opCtx) =>
        exec(opCtx.db, `refresh materialized view ${quoteIdent(name)}`),
    };
    ctx.postCommit.push(entry);
  } else {
    ctx.queue.push({
      op: `refreshMaterializedView("${name}")`,
      requires: { minMajor: 9 },
      run: (opCtx) =>
        exec(opCtx.db, `refresh materialized view ${quoteIdent(name)}`),
    });
  }
}

/** `DROP [MATERIALIZED] VIEW`. */
export function dropView(
  ctx: OpBuildContext,
  name: string,
  options: { materialized?: boolean; ifExists?: boolean } = {}
): void {
  const kind = options.materialized === true ? "materialized view" : "view";
  const ifExists = options.ifExists !== false ? "if exists " : "";
  ctx.queue.push({
    op: `dropView("${name}")`,
    run: (opCtx) =>
      exec(opCtx.db, `drop ${kind} ${ifExists}${quoteIdent(name)}`),
  });
}
