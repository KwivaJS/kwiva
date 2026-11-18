// Live schema introspection — `information_schema` + `pg_constraint` CHECK
// reads, since Kysely's introspector does not expose CHECK constraints.

import { sql } from "../dialect/kysely";

import type { AnyDb } from "./runner";

export interface LiveColumn {
  table: string;
  column: string;
  type: string;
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

export async function introspect(db: AnyDb): Promise<{
  columns: LiveColumn[];
  checks: LiveCheck[];
  indexes: LiveIndex[];
}> {
  const columns = (await sql`
    SELECT table_name AS "table", column_name AS "column", data_type AS "type",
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
  return {
    columns: columns.rows,
    checks: checks.rows,
    indexes: indexes.rows.map((i) => ({
      table: i.table,
      name: i.name,
      unique: i.definition.startsWith("CREATE UNIQUE"),
      columns: parseIndexColumns(i.definition),
    })),
  };
}

export function parseIndexColumns(definition: string): string[] {
  const match = /\(([^)]+)\)/.exec(definition);
  if (match?.[1] === undefined) return [];
  return match[1].split(",").map((c) => c.trim().replace(/^"|"$/g, ""));
}
