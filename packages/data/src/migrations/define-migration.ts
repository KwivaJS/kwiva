// defineMigration — named, ordered schema changes (10-database.md#migrations).
//
// The migration callback receives a `MigrationSchema`: `createTable` with a
// name-first column builder, `addColumn`/`dropTable`/`addIndex`, and
// `addComment` for table comments. The builder compiles to Kysely's schema
// builder (both drivers, no dialect conditionals in the file).

import type { ModelSearchField } from "@kwiva/core";

/** Options for a `searchable` migration op (ADR-0020 D2). */
export interface SearchableOptions {
  /** Postgres regconfig literal; default "english". */
  language?: string;
}

export interface ColumnBuilder {
  primary(): ColumnBuilder;
  nullable(): ColumnBuilder;
  unique(): ColumnBuilder;
  default(value: unknown): ColumnBuilder;
  references(table: string, column?: string): ColumnBuilder;
  comment(text: string): ColumnBuilder;
}

export interface ColumnTypeBuilder {
  uuid(): ColumnBuilder;
  string(): ColumnBuilder;
  text(): ColumnBuilder;
  integer(): ColumnBuilder;
  bigint(): ColumnBuilder;
  float(): ColumnBuilder;
  boolean(): ColumnBuilder;
  date(): ColumnBuilder;
  time(): ColumnBuilder;
  timestamp(): ColumnBuilder;
  json(): ColumnBuilder;
  ulid(): ColumnBuilder;
  enum(...values: string[]): ColumnBuilder;
}

export interface TableBuilder {
  id(): ColumnBuilder;
  timestamps(): void;
  softDeletes(column?: string): void;
  addColumn(name: string, build: (column: ColumnTypeBuilder) => void): void;
}

export interface MigrationSchema {
  createTable(name: string, build: (t: TableBuilder) => void): void;
  addColumn(table: string, build: (t: TableBuilder) => void): void;
  dropTable(name: string): void;
  addIndex(table: string, columns: string[], unique?: boolean): void;
  dropColumn(table: string, column: string): void;
  addComment(table: string, comment: string): void;
  /**
   * Add a stored generated `search_vector tsvector` column + GIN index.
   * Fields are the model's search declarations (camelCase + weight).
   */
  searchable(
    table: string,
    fields: ModelSearchField[],
    opts?: SearchableOptions
  ): void;
}

export interface Migration {
  name: string;
  up: (db: MigrationSchema) => void | Promise<void>;
  down?: (db: MigrationSchema) => void | Promise<void>;
}

/** Define a named migration (`up` applies, optional `down` rolls back). */
export function defineMigration(
  name: string,
  up: (db: MigrationSchema) => void | Promise<void>,
  down?: (db: MigrationSchema) => void | Promise<void>
): Migration {
  return { name, up, ...(down !== undefined ? { down } : {}) };
}
