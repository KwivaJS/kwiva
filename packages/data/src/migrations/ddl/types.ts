// DDL types — column specs and the table builder surface.

import type { OnDeleteAction } from "@kwivajs/core";

import type { MigrationCapability } from "../capability";

export interface ColumnSpec {
  name: string;
  type: string;
  primary?: boolean;
  nullable?: boolean;
  unique?: boolean;
  default?: unknown;
  /** SQL expression default (e.g. `uuidv7()`), emitted unquoted. */
  defaultRaw?: string;
  references?: { table: string; column?: string };
  onDelete?: OnDeleteAction;
  onUpdate?: OnDeleteAction;
  check?: string;
  comment?: string;
  enumValues?: string[];
  /** Native enum type backing this column (opt-in `enums: "native"`). */
  enumType?: { name: string; values: string[] };
  /** Identity generation (`generated always/by default as identity`). */
  identity?: "always" | "byDefault";
  /** Engine features this column type needs (citext, vector, …). */
  requires?: MigrationCapability;
}

export interface TableColumnBuilder {
  primary(): TableColumnBuilder;
  nullable(): TableColumnBuilder;
  unique(): TableColumnBuilder;
  default(value: unknown): TableColumnBuilder;
  /** Raw SQL default expression (e.g. `gen_random_uuid()`). */
  defaultRaw(expression: string): TableColumnBuilder;
  references(table: string, column?: string): TableColumnBuilder;
  comment(text: string): TableColumnBuilder;
  constrained(table?: string, column?: string): TableColumnBuilder;
  onDelete(action: OnDeleteAction): TableColumnBuilder;
  onUpdate(action: OnDeleteAction): TableColumnBuilder;
  cascadeOnDelete(): TableColumnBuilder;
  nullOnDelete(): TableColumnBuilder;
  after(column: string): never;
  first(): never;
  unsigned(): never;
}

export interface ForeignKeySpec {
  name: string;
  columns: string[];
  refTable: string;
  refColumns: string[];
  onDelete?: OnDeleteAction;
  onUpdate?: OnDeleteAction;
  notValid?: boolean;
}

export interface IndexSpec {
  name: string;
  columns: string[];
  unique?: boolean;
  where?: string;
  include?: string[];
  concurrently?: boolean;
  /** Access method: btree (default), gin, brin, gist, hash, hnsw. */
  using?: string;
  /** Operator class applied to every indexed column. */
  opclass?: string;
}

export interface TableSpec {
  columns: ColumnSpec[];
  foreignKeys?: ForeignKeySpec[];
  indexes?: IndexSpec[];
  /** Composite primary key (pivot tables); names columns in order. */
  primaryKey?: string[];
}

/** Options for `alterColumn` (type/null/default/identity). */
export interface AlterColumnSpec {
  type?: string;
  using?: string;
  nullable?: boolean;
  default?: unknown;
  defaultRaw?: string;
  dropDefault?: boolean;
  identity?: "always" | "byDefault";
  dropIdentity?: boolean;
}
