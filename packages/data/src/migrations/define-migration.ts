// defineMigration — named, ordered schema changes (10-database.md#migrations).
//
// The migration callback receives a `MigrationSchema`: Laravel-shaped column
// helpers (`foreignIdFor(...).constrained()`, `morphs()`), model-derived ops
// (`createTableForModel`, `addForeignKeyForModel`, …), and the hand-written
// name-first builder. Everything compiles to Kysely's schema builder so the
// same file works on both drivers.

import type { ModelSearchField, OnDeleteAction } from "@kwivajs/core";

import type { AlterColumnBuilder } from "./ops/columns";
import type { CreateExtensionOptions } from "./ops/extensions";
import type { IndexOptions } from "./ops/indexes";
import type { PolicyOptions } from "./ops/rls";
import type { VectorIndexOptions } from "./ops/vector";
import type { ViewOptions } from "./ops/views";

/** Options for a `searchable` migration op (ADR-0020 D2). */
export interface SearchableOptions {
  /** Postgres regconfig literal; default "english". */
  language?: string;
}

/** Referential actions on a generated foreign key. */
export interface ForeignKeyOptions {
  readonly name?: string;
  readonly onDelete?: OnDeleteAction;
  readonly onUpdate?: OnDeleteAction;
  /** Defer validation until the table is populated (`NOT VALID`). */
  readonly notValid?: boolean;
}

export interface ColumnBuilder {
  primary(): ColumnBuilder;
  nullable(): ColumnBuilder;
  unique(): ColumnBuilder;
  default(value: unknown): ColumnBuilder;
  /** Raw SQL default expression (e.g. `gen_random_uuid()`). */
  defaultRaw(expression: string): ColumnBuilder;
  references(table: string, column?: string): ColumnBuilder;
  comment(text: string): ColumnBuilder;
  /** Derive the referenced table/column from a related model. */
  constrained(table?: string, column?: string): ColumnBuilder;
  onDelete(action: OnDeleteAction): ColumnBuilder;
  onUpdate(action: OnDeleteAction): ColumnBuilder;
  cascadeOnDelete(): ColumnBuilder;
  nullOnDelete(): ColumnBuilder;
  /** PostgreSQL has no column ordering — always throws. */
  after(column: string): never;
  /** PostgreSQL has no column ordering — always throws. */
  first(): never;
  /** PostgreSQL has no unsigned integers — always throws. */
  unsigned(): never;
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
  /** A uuid column defaulting to Postgres 18's native `uuidv7()`. */
  uuidV7(): ColumnBuilder;
  /** Case-insensitive text (`citext`, requires the citext extension). */
  citext(): ColumnBuilder;
  /** pgvector column (`vector(n)`, requires the vector extension). */
  vector(dimensions?: number): ColumnBuilder;
  /** `integer generated always as identity`. */
  identity(): ColumnBuilder;
  /** `bigint generated always as identity`. */
  bigIdentity(): ColumnBuilder;
}

export interface MorphsOptions {
  /** Column type: `uuid` (default) or `bigint`. */
  readonly type?: "uuid" | "bigint";
  /** Emit nullable `{name}_id` / `{name}_type` columns. */
  readonly nullable?: boolean;
}

export interface TableBuilder {
  id(): ColumnBuilder;
  foreignId(name: string): ColumnBuilder;
  /** `{relation}_id` column derived from a model's belongsTo relation. */
  foreignIdFor(model: object, relation: string): ColumnBuilder;
  timestamps(): void;
  softDeletes(column?: string): void;
  /** `{name}_id` + `{name}_type` (Laravel `morphs`). */
  morphs(name: string, options?: MorphsOptions): void;
  /** Composite primary key over the named columns (pivot tables). */
  primary(columns: string[]): void;
  addColumn(name: string, build: (column: ColumnTypeBuilder) => void): void;
  addForeignKey(
    columns: string[],
    refTable: string,
    refColumns?: string[],
    options?: ForeignKeyOptions
  ): void;
}

export interface MigrationSchema {
  createTable(name: string, build: (t: TableBuilder) => void): void;
  /** Create a table from a registered model's IR (immutable once applied). */
  createTableForModel(model: object, build?: (t: TableBuilder) => void): void;
  addColumn(table: string, build: (t: TableBuilder) => void): void;
  addColumnForModel(
    model: object,
    name: string,
    build: (t: TableBuilder) => void
  ): void;
  /** Add every IR column not yet declared in the migration (drift helper). */
  addColumnsForModel(model: object, build?: (t: TableBuilder) => void): void;
  dropTable(name: string): void;
  dropTableIfExists(name: string): void;
  /** Drop a model's table by convention. */
  dropTableForModel(model: object): void;
  addIndex(table: string, columns: string[], unique?: boolean): void;
  addIndexForModel(model: object, columns?: string[], unique?: boolean): void;
  dropIndex(table: string, name: string): void;
  dropColumn(table: string, column: string): void;
  addComment(table: string, comment: string): void;
  addForeignKey(
    table: string,
    columns: string[],
    refTable: string,
    refColumns?: string[],
    options?: ForeignKeyOptions
  ): void;
  dropForeignKey(table: string, columns: string[], name?: string): void;
  /** Drop + re-add a `text + CHECK` constraint (enum value drift). */
  rewriteCheck(table: string, column: string, values: string[]): void;
  /** Run an op after the migration transaction commits (CONCURRENTLY/VACUUM). */
  afterCommit(op: import("./phases").MigrationOp): void;
  /** Add the FK constraint for a model's belongsTo relation. */
  addForeignKeyForModel(
    model: object,
    relation: string,
    options?: ForeignKeyOptions
  ): void;
  dropForeignKeyForModel(model: object, relation: string): void;
  renameColumn(table: string, from: string, to: string): void;
  renameTable(from: string, to: string): void;
  /**
   * Add a stored generated `search_vector tsvector` column + GIN index.
   * Fields are the model's search declarations (camelCase + weight).
   */
  searchable(
    table: string,
    fields: ModelSearchField[],
    opts?: SearchableOptions
  ): void;
  /** Drop the search vector column + GIN index (inverse of `searchable`). */
  dropSearchable(table: string): void;
  /** Use the search fields declared on the model IR. */
  addSearchableForModel(model: object, opts?: SearchableOptions): void;

  // --- PostgreSQL advanced surface -------------------------------------
  /** `CREATE EXTENSION` (gated on the engine's available extensions). */
  createExtension(name: string, options?: CreateExtensionOptions): void;
  /** Alias of `createExtension`; `db.extension("vector")` guards pgvector. */
  extension(name: string, options?: CreateExtensionOptions): void;
  /** `DROP EXTENSION`. */
  dropExtension(name: string, options?: { ifExists?: boolean }): void;
  /** `ALTER COLUMN` type / null / default / identity change. */
  alterColumn(
    table: string,
    column: string,
    build: (c: AlterColumnBuilder) => void
  ): void;
  /**
   * `CREATE INDEX` with advanced options. `concurrently: true` runs after
   * commit (`CREATE INDEX CONCURRENTLY`).
   */
  createIndex(table: string, columns: string[], options?: IndexOptions): void;
  /**
   * pgvector index sugar over `createIndex`: `vectorIndex(table, column,
   * { type: "hnsw", metric: "cosine" })` → `using hnsw (column
   * vector_cosine_ops)`.
   */
  vectorIndex(
    table: string,
    column: string,
    options?: VectorIndexOptions
  ): void;
  /** `CREATE [OR REPLACE] [MATERIALIZED] VIEW`. */
  createView(name: string, query: string, options?: ViewOptions): void;
  /** `REFRESH MATERIALIZED VIEW [CONCURRENTLY]`. */
  refreshMaterializedView(
    name: string,
    options?: { concurrently?: boolean }
  ): void;
  /** `DROP [MATERIALIZED] VIEW`. */
  dropView(
    name: string,
    options?: { materialized?: boolean; ifExists?: boolean }
  ): void;
  /** `ALTER TABLE … ENABLE ROW LEVEL SECURITY`. */
  enableRowLevelSecurity(table: string): void;
  /** `ALTER TABLE … FORCE ROW LEVEL SECURITY` (applies to the owner). */
  forceRowLevelSecurity(table: string): void;
  /** `ALTER TABLE … DISABLE ROW LEVEL SECURITY`. */
  disableRowLevelSecurity(table: string): void;
  /** `CREATE POLICY`. */
  createPolicy(table: string, name: string, options?: PolicyOptions): void;
  /** `DROP POLICY`. */
  dropPolicy(
    table: string,
    name: string,
    options?: { ifExists?: boolean }
  ): void;
  /** Native `CREATE TYPE … AS ENUM` (additive-only). */
  createEnum(name: string, values: string[]): void;
  /** `ALTER TYPE … ADD VALUE` (runs after commit; additive-only). */
  addEnumValue(
    name: string,
    value: string,
    options?: { before?: string; after?: string; ifNotExists?: boolean }
  ): void;
  /** Native enum removal is unsupported (additive-only); throws. */
  removeEnumValue(name: string, value: string): never;
  /** Native enum reorder is unsupported; throws. */
  reorderEnum(name: string): never;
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
