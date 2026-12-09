// PostgreSQL 18 + post-commit operations as first-class `MigrationOp`s.
//
// Use via `db.afterCommit(op)` for the post-commit ones, or queue as schema
// ops. All carry `requires` so `requireCapability` can fail before emitting
// SQL. `uuidv7()` is native on PG18 (with `pg_uuidv7` / app-side fallback on
// older engines — see `capability.ts`).

import { sql } from "../../dialect/kysely";
import type { MigrationCapability } from "../capability";
import type { MigrationOp, OpContext } from "../phases";

const PG18: MigrationCapability = { minMajor: 18 };

function raw(text: string): (ctx: OpContext) => Promise<void> {
  return async (ctx: OpContext) => {
    await sql.raw(text).execute(ctx.db);
  };
}

function q(name: string): string {
  return `"${name.replace(/"/g, '""')}"`;
}

/** `ALTER TABLE … ALTER COLUMN … SET DEFAULT uuidv7()`. */
export function defaultUuidV7(table: string, column: string): MigrationOp {
  return {
    phase: "schema",
    requires: PG18,
    up: raw(
      `alter table ${q(table)} alter column ${q(column)} set default uuidv7()`
    ),
    down: raw(`alter table ${q(table)} alter column ${q(column)} drop default`),
  };
}

/** Add a virtual generated column (PG18 `GENERATED ALWAYS AS (...) VIRTUAL`). */
export function addVirtualGenerated(
  table: string,
  column: string,
  type: string,
  expression: string
): MigrationOp {
  return {
    phase: "schema",
    requires: PG18,
    up: raw(
      `alter table ${q(table)} add column ${q(column)} ${type} generated always as (${expression}) virtual`
    ),
    down: raw(`alter table ${q(table)} drop column ${q(column)}`),
  };
}

/** `CHECK ... NOT ENFORCED` (PG18). */
export function addNotEnforcedCheck(
  table: string,
  name: string,
  expression: string
): MigrationOp {
  return {
    phase: "schema",
    requires: PG18,
    up: raw(
      `alter table ${q(table)} add constraint ${q(name)} check (${expression}) not enforced`
    ),
    down: raw(`alter table ${q(table)} drop constraint if exists ${q(name)}`),
  };
}

/** Temporal PK `PRIMARY KEY (..., range WITHOUT OVERLAPS)`. Needs `btree_gist`. */
export function withoutOverlapsPrimaryKey(
  table: string,
  columns: string[],
  rangeColumn: string
): MigrationOp {
  const cols = [...columns, `${q(rangeColumn)} without overlaps`].join(", ");
  return {
    phase: "schema",
    requires: { minMajor: 18, extensions: ["btree_gist"] },
    up: raw(`alter table ${q(table)} add primary key (${cols})`),
    down: raw(
      `alter table ${q(table)} drop constraint if exists ${q(`${table}_pkey`)}`
    ),
  };
}

/** `ADD CONSTRAINT ... NOT VALID`. */
export function notValidForeignKey(
  table: string,
  name: string,
  columns: string[],
  refTable: string,
  refColumns: string[]
): MigrationOp {
  return {
    phase: "schema",
    up: raw(
      `alter table ${q(table)} add constraint ${q(name)} foreign key (${columns.map(q).join(", ")}) references ${q(refTable)} (${refColumns.map(q).join(", ")}) not valid`
    ),
    down: raw(`alter table ${q(table)} drop constraint if exists ${q(name)}`),
  };
}

/** `ALTER TABLE … VALIDATE CONSTRAINT`. */
export function validateConstraint(table: string, name: string): MigrationOp {
  return {
    phase: "schema",
    up: raw(`alter table ${q(table)} validate constraint ${q(name)}`),
  };
}

/** `CREATE INDEX CONCURRENTLY` — runs after commit. */
export function addIndexConcurrently(
  table: string,
  columns: string[],
  name: string,
  options: { unique?: boolean; where?: string; using?: string } = {}
): MigrationOp {
  const using = options.using ?? "btree";
  const unique = options.unique === true ? "unique " : "";
  const where = options.where ? ` where ${options.where}` : "";
  return {
    phase: "afterCommit",
    // No fallback inside a transaction; fall back to a plain index on engines
    // without CONCURRENTLY.
    requires: { minMajor: 9, fallback: "plain-index" },
    up: raw(
      `create ${unique}index concurrently if not exists ${q(name)} on ${q(table)} using ${using} (${columns.map(q).join(", ")})${where}`
    ),
    fallback: raw(
      `create ${unique}index if not exists ${q(name)} on ${q(table)} using ${using} (${columns.map(q).join(", ")})${where}`
    ),
    down: raw(`drop index concurrently if exists ${q(name)}`),
  };
}

/** `REFRESH MATERIALIZED VIEW CONCURRENTLY`. */
export function refreshMaterializedViewConcurrently(view: string): MigrationOp {
  return {
    phase: "afterCommit",
    up: raw(`refresh materialized view concurrently ${q(view)}`),
  };
}

/** `ANALYZE`. */
export function analyze(table?: string): MigrationOp {
  return {
    phase: "afterCommit",
    up: raw(`analyze${table ? ` ${q(table)}` : ""}`),
  };
}

/** `VACUUM`. */
export function vacuum(table?: string): MigrationOp {
  return {
    phase: "afterCommit",
    up: raw(`vacuum${table ? ` ${q(table)}` : ""}`),
  };
}
