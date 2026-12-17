// Live schema introspection — `information_schema` + `pg_constraint` CHECK
// reads, since Kysely's introspector does not expose CHECK constraints.

import type { OnDeleteAction } from "@kwivajs/core";

import { sql } from "../dialect/kysely";

import type { AnyDb } from "./runner";

export interface LiveColumn {
  table: string;
  column: string;
  type: string;
  /** Underlying type name (`information_schema.columns.udt_name`). */
  udtName?: string;
  nullable: boolean;
  hasDefault: boolean;
}

export interface LiveCheck {
  table: string;
  name: string;
  definition: string;
}

export interface LiveIndex {
  table: string;
  name: string;
  unique: boolean;
  columns: string[];
}

export interface LiveForeignKey {
  table: string;
  name: string;
  columns: string[];
  refTable: string;
  refColumns: string[];
  /** Referential delete action, mapped from `pg_constraint.confdeltype`. */
  onDelete?: OnDeleteAction;
}

export interface LiveEnum {
  name: string;
  values: string[];
}

export interface LiveSchema {
  columns: LiveColumn[];
  checks: LiveCheck[];
  indexes: LiveIndex[];
  foreignKeys: LiveForeignKey[];
  enums: LiveEnum[];
}

/** Parse a Postgres array literal (`{a,b}`) or an already-parsed JS array. */
export function parsePgArray(value: unknown): string[] {
  if (Array.isArray(value)) return value.map((item) => String(item));
  const text = String(value ?? "");
  const inner = text.replace(/^\{/, "").replace(/\}$/, "");
  if (inner === "") return [];
  return inner.split(",").map((item) => item.replace(/^"|"$/g, ""));
}

/** Split `a, "b c"` into identifier names. */
function parseIdentList(value: string): string[] {
  return value
    .split(",")
    .map((item) => item.trim().replace(/^"|"$/g, ""))
    .filter((item) => item !== "");
}

/** Unqualified table name from a regclass text (`public.posts` → `posts`). */
export function bareTableName(value: string): string {
  return value.replace(/^public\./, "").replace(/^"|"$/g, "");
}

const FK_DEFINITION =
  /FOREIGN KEY \(([^)]+)\) REFERENCES [^(]+\(([^)]+)\)(.*)$/;

/** `pg_constraint.confdeltype` → the model DSL's referential action. */
function deleteAction(code: string | undefined): OnDeleteAction | undefined {
  switch (code) {
    case "c":
      return "cascade";
    case "n":
      return "setNull";
    case "r":
      return "restrict";
    case "a":
      return "noAction";
    default:
      return undefined;
  }
}

function parseForeignKey(row: {
  table: string;
  name: string;
  refTable: string;
  onDelete?: string;
  definition: string;
}): LiveForeignKey | undefined {
  const match = FK_DEFINITION.exec(row.definition);
  if (match?.[1] === undefined || match[2] === undefined) return undefined;
  const onDelete = deleteAction(row.onDelete);
  return {
    table: bareTableName(row.table),
    name: row.name,
    columns: parseIdentList(match[1]),
    refTable: bareTableName(row.refTable),
    refColumns: parseIdentList(match[2]),
    ...(onDelete !== undefined ? { onDelete } : {}),
  };
}

export async function introspect(db: AnyDb): Promise<LiveSchema> {
  const columns = (await sql`
    SELECT table_name AS "table", column_name AS "column", data_type AS "type",
           udt_name AS "udtName",
           (is_nullable = 'YES') AS "nullable",
           (column_default IS NOT NULL) AS "hasDefault"
    FROM information_schema.columns
    WHERE table_schema = 'public'
  `.execute(db)) as unknown as { rows: LiveColumn[] };
  const checks = (await sql`
    SELECT conrelid::regclass::text AS "table", conname AS "name",
           pg_get_constraintdef(oid) AS "definition"
    FROM pg_constraint
    WHERE contype = 'c' AND connamespace = 'public'::regnamespace
  `.execute(db)) as unknown as { rows: LiveCheck[] };
  const indexes = (await sql`
    SELECT tablename AS "table", indexname AS "name", indexdef AS "definition"
    FROM pg_indexes
    WHERE schemaname = 'public'
  `.execute(db)) as unknown as {
    rows: Array<{ table: string; name: string; definition: string }>;
  };
  const foreignKeys = (await sql`
    SELECT conrelid::regclass::text AS "table", conname AS "name",
           confrelid::regclass::text AS "refTable", confdeltype AS "onDelete",
           pg_get_constraintdef(oid) AS "definition"
    FROM pg_constraint
    WHERE contype = 'f' AND connamespace = 'public'::regnamespace
  `.execute(db)) as unknown as {
    rows: Array<{
      table: string;
      name: string;
      refTable: string;
      onDelete?: string;
      definition: string;
    }>;
  };
  const enums = (await sql`
    SELECT t.typname AS "name",
           array_agg(e.enumlabel ORDER BY e.enumsortorder) AS "values"
    FROM pg_type t
    JOIN pg_enum e ON e.enumtypid = t.oid
    JOIN pg_namespace n ON n.oid = t.typnamespace
    WHERE n.nspname = 'public'
    GROUP BY t.typname
  `.execute(db)) as unknown as {
    rows: Array<{ name: string; values: unknown }>;
  };
  return {
    columns: columns.rows,
    checks: checks.rows.map((check) => ({
      ...check,
      table: bareTableName(check.table),
    })),
    indexes: indexes.rows.map((i) => ({
      table: i.table,
      name: i.name,
      unique: i.definition.startsWith("CREATE UNIQUE"),
      columns: parseIndexColumns(i.definition),
    })),
    foreignKeys: foreignKeys.rows
      .map(parseForeignKey)
      .filter((fk): fk is LiveForeignKey => fk !== undefined),
    enums: enums.rows.map((row) => ({
      name: row.name,
      values: parsePgArray(row.values),
    })),
  };
}

export function parseIndexColumns(definition: string): string[] {
  const match = /\(([^)]+)\)/.exec(definition);
  if (match?.[1] === undefined) return [];
  return match[1].split(",").map((c) => c.trim().replace(/^"|"$/g, ""));
}

/** Map `information_schema.data_type` to the IR's canonical type name. */
export function normalizeLiveType(type: string): string {
  switch (type) {
    case "timestamp with time zone":
      return "timestamptz";
    case "timestamp without time zone":
      return "timestamp";
    case "time without time zone":
      return "time";
    case "time with time zone":
      return "timetz";
    case "character varying":
      return "varchar";
    case "USER-DEFINED":
      return "user-defined";
    default:
      return type;
  }
}
