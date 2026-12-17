// Row-level security operations — enable/force RLS and manage policies.
//
// RLS is silent for the table owner unless `FORCE ROW LEVEL SECURITY` is set;
// `forceRowLevelSecurity` is the explicit opt-in.

import { KwivaError } from "@kwivajs/core";

import type { OpBuildContext } from "./context";
import { exec, identList, quoteIdent } from "./sql";

export type PolicyCommand = "all" | "select" | "insert" | "update" | "delete";

export interface PolicyOptions {
  readonly command?: PolicyCommand;
  /** Roles the policy applies to (default `public`). */
  readonly to?: readonly string[];
  /** Row visibility expression for SELECT/UPDATE/DELETE. */
  readonly using?: string;
  /** Row acceptance expression for INSERT/UPDATE. */
  readonly withCheck?: string;
  /** `AS RESTRICTIVE` (default permissive). */
  readonly restrictive?: boolean;
}

function toggle(
  ctx: OpBuildContext,
  table: string,
  phrase: string,
  label: string
): void {
  ctx.queue.push({
    op: label,
    requires: { minMajor: 9 },
    run: (opCtx) =>
      exec(opCtx.db, `alter table ${quoteIdent(table)} ${phrase}`),
  });
}

/** `ALTER TABLE … ENABLE ROW LEVEL SECURITY`. */
export function enableRowLevelSecurity(
  ctx: OpBuildContext,
  table: string
): void {
  toggle(
    ctx,
    table,
    "enable row level security",
    `enableRowLevelSecurity("${table}")`
  );
}

/** `ALTER TABLE … FORCE ROW LEVEL SECURITY` (applies to the owner too). */
export function forceRowLevelSecurity(
  ctx: OpBuildContext,
  table: string
): void {
  toggle(
    ctx,
    table,
    "force row level security",
    `forceRowLevelSecurity("${table}")`
  );
}

/** `ALTER TABLE … DISABLE ROW LEVEL SECURITY`. */
export function disableRowLevelSecurity(
  ctx: OpBuildContext,
  table: string
): void {
  toggle(
    ctx,
    table,
    "disable row level security",
    `disableRowLevelSecurity("${table}")`
  );
}

function policySql(
  table: string,
  name: string,
  options: PolicyOptions
): string {
  const parts = [
    `create policy ${quoteIdent(name)} on ${quoteIdent(table)}`,
    `as ${options.restrictive === true ? "restrictive" : "permissive"}`,
    `for ${options.command ?? "all"}`,
  ];
  if (options.to !== undefined && options.to.length > 0) {
    parts.push(`to ${identList([...options.to])}`);
  }
  if (options.using !== undefined) parts.push(`using (${options.using})`);
  if (options.withCheck !== undefined)
    parts.push(`with check (${options.withCheck})`);
  return parts.join(" ");
}

/** `CREATE POLICY`. */
export function createPolicy(
  ctx: OpBuildContext,
  table: string,
  name: string,
  options: PolicyOptions = {}
): void {
  if (name === "")
    throw new KwivaError("MIGRATION", "createPolicy requires a policy name");
  ctx.queue.push({
    op: `createPolicy("${table}", "${name}")`,
    requires: { minMajor: 9 },
    run: (opCtx) => exec(opCtx.db, policySql(table, name, options)),
  });
}

/** `DROP POLICY`. */
export function dropPolicy(
  ctx: OpBuildContext,
  table: string,
  name: string,
  options: { ifExists?: boolean } = {}
): void {
  const ifExists = options.ifExists !== false ? "if exists " : "";
  ctx.queue.push({
    op: `dropPolicy("${table}", "${name}")`,
    run: (opCtx) =>
      exec(
        opCtx.db,
        `drop policy ${ifExists}${quoteIdent(name)} on ${quoteIdent(table)}`
      ),
  });
}
