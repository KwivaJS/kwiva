// Native PostgreSQL enum operations (opt-in via `DatabaseConfig.enums`).
//
// Enums are additive-only: values can be added (after commit, because a value
// added inside a transaction is not usable until it commits), never removed or
// reordered without a table rewrite. Those attempts fail at DSL time.

import { KwivaError } from "@kwivajs/core";

import type { QueueEntry } from "../phases";
import type { OpBuildContext } from "./context";
import { exec, literal, quoteIdent } from "./sql";

function requireValues(values: string[]): void {
  if (values.length === 0)
    throw new KwivaError("MIGRATION", "enum requires at least one value");
  for (const value of values) {
    if (value === "")
      throw new KwivaError("MIGRATION", "enum values must not be empty");
  }
}

/** `CREATE TYPE … AS ENUM` (idempotent). */
export function createEnum(
  ctx: OpBuildContext,
  name: string,
  values: string[]
): void {
  if (name === "")
    throw new KwivaError("MIGRATION", "createEnum requires a name");
  requireValues(values);
  const list = values.map(literal).join(", ");
  ctx.queue.push({
    op: `createEnum("${name}")`,
    requires: { minMajor: 9 },
    run: (opCtx) =>
      exec(
        opCtx.db,
        `do $$ begin create type ${quoteIdent(name)} as enum (${list}); exception when duplicate_object then null; end $$`
      ),
  });
}

/** `ALTER TYPE … ADD VALUE` (runs after commit). */
export function addEnumValue(
  ctx: OpBuildContext,
  name: string,
  value: string,
  options: { before?: string; after?: string; ifNotExists?: boolean } = {}
): void {
  if (value === "")
    throw new KwivaError("MIGRATION", "addEnumValue requires a value");
  if (options.before !== undefined && options.after !== undefined) {
    throw new KwivaError(
      "MIGRATION",
      "addEnumValue accepts either before or after, not both"
    );
  }
  const ifNotExists = options.ifNotExists !== false ? "if not exists " : "";
  const where =
    options.before !== undefined
      ? ` before ${literal(options.before)}`
      : options.after !== undefined
        ? ` after ${literal(options.after)}`
        : "";
  const entry: QueueEntry = {
    op: `addEnumValue("${name}")`,
    requires: { minMajor: 9 },
    run: (opCtx) =>
      exec(
        opCtx.db,
        `alter type ${quoteIdent(name)} add value ${ifNotExists}${literal(value)}${where}`
      ),
  };
  ctx.postCommit.push(entry);
}

/** Native enum values cannot be removed without rewriting every column. */
export function removeEnumValue(
  _ctx: OpBuildContext,
  name: string,
  value: string
): never {
  throw new KwivaError(
    "MIGRATION",
    `removeEnumValue("${name}", "${value}") is not supported: native enums are additive-only; create a new type and migrate the column`
  );
}

/** Native enum value order is fixed at creation. */
export function reorderEnum(_ctx: OpBuildContext, name: string): never {
  throw new KwivaError(
    "MIGRATION",
    `reorderEnum("${name}") is not supported: native enum order is fixed; create a new type and migrate the column`
  );
}
