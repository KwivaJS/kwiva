// `searchable` migration op — stored generated tsvector + GIN index (ADR-0020 D2).
//
// All SQL goes through the `sql` tag re-exported by `dialect/kysely`; this file
// never imports Kysely directly (engine seal). Column names come from the
// model's search declarations and are quoted via `sql.ref`; the language is
// sanitized to a regconfig identifier literal before being emitted as raw SQL.

import {
  SEARCH_LANGUAGE_PATTERN,
  toSnakeCase,
  type ModelSearchField,
} from "@kwivajs/core";

import { sql } from "../dialect/kysely";
import type { SearchableOptions } from "./define-migration";
import type { AnyDb } from "./runner";

/** Generated tsvector column name (fixed by ADR-0020). */
export const SEARCH_VECTOR_COLUMN = "search_vector";

/** Conventional GIN index name for a searchable table. */
export function searchIndexName(table: string): string {
  return `${table}_search_vector_gin`;
}

/** Keep the regconfig literal to a plain identifier, or fall back to english. */
export function sanitizeLanguage(language: string | undefined): string {
  const value = language ?? "english";
  return SEARCH_LANGUAGE_PATTERN.test(value) ? value : "english";
}

/** setweight(to_tsvector(lang, coalesce(col, '')), 'W') per field, joined by ||. */
export function searchVectorExpression(
  fields: ModelSearchField[],
  language: string | undefined
): ReturnType<typeof sql.join> {
  const lang = sql.raw(`'${sanitizeLanguage(language)}'`);
  const parts = fields.map((field) => {
    const column = toSnakeCase(field.field);
    const weight = field.weight ?? "A";
    const literal = /^[A-D]$/.test(weight) ? weight : "A";
    return sql`setweight(to_tsvector(${lang}, coalesce(${sql.ref(column)}, '')), ${sql.raw(`'${literal}'`)})`;
  });
  return sql.join(parts, sql.raw(" || "));
}

/** Rebuild a model's GIN index after a bulk import or index recreation. */
export async function reindexSearch(db: AnyDb, table: string): Promise<void> {
  await sql`reindex index ${sql.ref(searchIndexName(table))}`.execute(db);
}

export interface SearchCapability {
  version: string;
  supported: boolean;
}

/** Check the live Postgres version (both supported drivers) for FTS support. */
export async function searchCapability(db: AnyDb): Promise<SearchCapability> {
  const result = await sql<{ version: string }>`
    select current_setting('server_version') as version
  `.execute(db);
  const version = String(result.rows[0]?.version ?? "0");
  const major = Number.parseInt(version, 10);
  return { version, supported: Number.isFinite(major) && major >= 12 };
}

/** Cheap post-reindex probe: the tsvector column and FTS operators still work. */
export async function probeSearch(db: AnyDb, table: string): Promise<void> {
  await sql`select 1 from ${sql.table(table)} where ${sql.ref(
    SEARCH_VECTOR_COLUMN
  )} @@ websearch_to_tsquery('english', 'kwiva') limit 0`.execute(db);
}

/** Add the generated column and GIN index for a searchable model. */
export async function applySearchable(
  db: AnyDb,
  table: string,
  fields: ModelSearchField[],
  opts: SearchableOptions = {}
): Promise<void> {
  if (fields.length === 0)
    throw new Error(
      `searchable("${table}") requires at least one field to index`
    );
  const expression = searchVectorExpression(fields, opts.language);
  await sql`alter table ${sql.table(table)} add column if not exists ${sql.ref(
    SEARCH_VECTOR_COLUMN
  )} tsvector generated always as (${expression}) stored`.execute(db);
  await sql`create index if not exists ${sql.ref(searchIndexName(table))} on ${sql.table(
    table
  )} using gin (${sql.ref(SEARCH_VECTOR_COLUMN)})`.execute(db);
}

/** Drop the generated search vector column and its GIN index. */
export async function dropSearchable(db: AnyDb, table: string): Promise<void> {
  await sql`drop index if exists ${sql.ref(searchIndexName(table))}`.execute(
    db
  );
  await sql`alter table ${sql.table(table)} drop column if exists ${sql.ref(
    SEARCH_VECTOR_COLUMN
  )}`.execute(db);
}
