// Naming conventions — one source of truth (kysely-pglite-bunsql.md D7).
//
// Tables: `snake_case(pluralize(constName))` (`Post` → `posts`,
// `BlogPost` → `blog_posts`). Columns: camelCase fields → snake_case.
// FK columns: `snake_case(relation)_id`. Pivot tables: the two singular
// table names, alphabetical, joined with `_`.

import pluralize from "pluralize";

import { toSnakeCase, type ModelDefinition } from "@kwivajs/core";

import type { BoundModel } from "../model/define-model";
import type { FieldRefArg, RelRefArg } from "./builder";
import type { FieldsRecord } from "../model/fields";

/** `Post` → `posts`, `BlogPost` → `blog_posts`. */
export function tableName(modelName: string): string {
  return toSnakeCase(pluralize(modelName));
}

/** `publishedAt` → `published_at` (core). */
export function columnName(field: string): string {
  return toSnakeCase(field);
}

/** `author` → `author_id`. */
export function fkColumn(relation: string): string {
  return `${toSnakeCase(relation)}_id`;
}

/** `posts` + `tags` → `post_tag` (singular, alphabetical). */
export function pivotTable(tableA: string, tableB: string): string {
  const singular = (t: string) => pluralize.singular(t);
  return [singular(tableA), singular(tableB)].sort().join("_");
}

/** Conventional index name: `posts_author_title_idx` (`_uniq` for unique). */
export function indexName(
  table: string,
  columns: string[],
  unique: boolean
): string {
  return `${table}_${columns.join("_")}_${unique ? "uniq" : "idx"}`;
}

export interface ColumnMaps {
  /** field key (camelCase incl. `authorId` FK aliases) → column. */
  byField: Map<string, string>;
  /** column → field key (hydration inverse). */
  byColumn: Map<string, string>;
}

/** Resolve a field reference (callback, row key, or raw string) to key + rawness. */
export function fieldKey<F extends FieldsRecord>(
  bound: BoundModel,
  ref: FieldRefArg<F>
): { key: string; raw: boolean } {
  if (typeof ref === "function") {
    const key = tryFieldKey(
      ref as unknown as (f: Record<string, string>) => unknown
    );
    if (key === undefined) throw new Error("invalid field reference");
    return { key, raw: false };
  }
  const key = ref as string;
  // A declared field name (or a belongsTo/morphTo FK alias) is a field and is
  // translated through the binding. Everything else is a raw column string.
  if (bound.ir.fields[key] !== undefined) return { key, raw: false };
  for (const relation of Object.values(bound.ir.relations)) {
    if (relation.type === "belongsTo" && key === `${relation.name}Id`)
      return { key, raw: false };
    if (
      relation.type === "morphTo" &&
      (key === `${relation.name}Id` || key === `${relation.name}Type`)
    )
      return { key, raw: false };
  }
  return { key, raw: true };
}

/**
 * Probe a function with the field-name proxy: field callbacks (`f => f.title`)
 * return a string key; group callbacks (`q => {...}`) throw when their body
 * calls builder methods on the proxy. Distinguishes the two `where()` forms.
 */
export function tryFieldKey(
  fn: (f: Record<string, string>) => unknown
): string | undefined {
  try {
    const proxy = new Proxy({}, { get: (_, p) => p as string }) as Record<
      string,
      string
    >;
    const out = fn(proxy);
    return typeof out === "string" ? out : undefined;
  } catch {
    return undefined;
  }
}

/** Resolve a relation reference (callback or relation name) to its name. */
export function relName<F extends FieldsRecord>(ref: RelRefArg<F>): string {
  if (typeof ref === "function") {
    const proxy = new Proxy({}, { get: (_, p) => p as string }) as Record<
      string,
      string
    >;
    return (ref as (f: Record<string, string>) => string)(proxy);
  }
  return ref as string;
}

/** Build field↔column maps from a compiled IR (FK aliases included). */
const columnMaps = new WeakMap<ModelDefinition, ColumnMaps>();

export function tableColumns(ir: ModelDefinition): ColumnMaps {
  const cached = columnMaps.get(ir);
  if (cached !== undefined) return cached;
  const byField = new Map<string, string>();
  const byColumn = new Map<string, string>();
  for (const field of Object.values(ir.fields)) {
    byField.set(field.name, field.column);
    byColumn.set(field.column, field.name);
  }
  for (const relation of Object.values(ir.relations)) {
    if (relation.type === "belongsTo") {
      const column = fkColumn(relation.name);
      byField.set(`${relation.name}Id`, column);
      if (!byColumn.has(column)) byColumn.set(column, `${relation.name}Id`);
    } else if (relation.type === "morphTo") {
      const idColumn = fkColumn(relation.name);
      const typeColumn = `${toSnakeCase(relation.name)}_type`;
      byField.set(`${relation.name}Id`, idColumn);
      byField.set(`${relation.name}Type`, typeColumn);
      if (!byColumn.has(idColumn)) byColumn.set(idColumn, `${relation.name}Id`);
      if (!byColumn.has(typeColumn))
        byColumn.set(typeColumn, `${relation.name}Type`);
    }
  }
  const maps = { byField, byColumn };
  columnMaps.set(ir, maps);
  return maps;
}
