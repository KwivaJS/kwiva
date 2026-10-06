// defineMigration — named, ordered schema changes (10-database.md#migrations).
//
// The migration callback receives a `MigrationSchema`: `createTable` with a
// field-DSL-ish column builder, `addColumn`/`dropTable`/`addIndex`. The
// builder compiles to Kysely's schema builder (both drivers, no dialect
// conditionals in the file).

export interface ColumnBuilder {
  primary(): ColumnBuilder;
  nullable(): ColumnBuilder;
  unique(): ColumnBuilder;
  default(value: unknown): ColumnBuilder;
  references(table: string, column?: string): ColumnBuilder;
}

export interface TableBuilder {
  id(): ColumnBuilder;
  uuid(name: string): ColumnBuilder;
  string(name: string): ColumnBuilder;
  text(name: string): ColumnBuilder;
  integer(name: string): ColumnBuilder;
  bigint(name: string): ColumnBuilder;
  float(name: string): ColumnBuilder;
  boolean(name: string): ColumnBuilder;
  date(name: string): ColumnBuilder;
  time(name: string): ColumnBuilder;
  timestamp(name: string): ColumnBuilder;
  json(name: string): ColumnBuilder;
}

export interface MigrationSchema {
  createTable(name: string, build: (t: TableBuilder) => void): void;
  addColumn(table: string, build: (t: TableBuilder) => void): void;
  dropTable(name: string): void;
  addIndex(table: string, columns: string[], unique?: boolean): void;
  dropColumn(table: string, column: string): void;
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
