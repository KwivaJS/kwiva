// Naming conventions — one source of truth (kysely-pglite-bunsql.md D7).
//
// Tables: `snake_case(pluralize(constName))` (`Post` → `posts`,
// `BlogPost` → `blog_posts`). Columns: camelCase fields → snake_case.
// FK columns: `snake_case(relation)_id`. Pivot tables: the two singular
// table names, alphabetical, joined with `_`.

import pluralize from "pluralize";

import { toSnakeCase, type ModelDefinition } from "@kwiva/core";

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

/** Build field↔column maps from a compiled IR (FK aliases included). */
export function tableColumns(ir: ModelDefinition): ColumnMaps {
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
    }
  }
  return { byField, byColumn };
}
