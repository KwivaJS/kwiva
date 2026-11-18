// `searchable` migration op — stored generated tsvector + GIN index (ADR-0020 D2).
//
// All SQL goes through the `sql` tag re-exported by `dialect/kysely`; this file
// never imports Kysely directly (engine seal). Column names come from the
// model's search declarations and are quoted via `sql.ref`; the language is
// sanitized to a regconfig identifier literal before being emitted as raw SQL.

import { toSnakeCase, type ModelSearchField } from "@kwiva/core";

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
  return /^[A-Za-z_][A-Za-z0-9_]*$/.test(value) ? value : "english";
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
  await sql`alter table ${sql.table(table)} add column ${sql.ref(
    SEARCH_VECTOR_COLUMN
  )} tsvector generated always as (${expression}) stored`.execute(db);
  await sql`create index ${sql.ref(searchIndexName(table))} on ${sql.table(
    table
  )} using gin (${sql.ref(SEARCH_VECTOR_COLUMN)})`.execute(db);
}
