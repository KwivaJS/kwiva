// DDL core — column specs, the hand-written migration table builder, and
// IR→DDL compilation shared by `migrateGenerate` and test schema sync.
//
// Column DSL defaults to NOT NULL (`.nullable()` opts out), matching the
// documented migration files (10-database.md#migrations-and-seeding).

import type { FieldKind } from "@kwiva/core";
import type { ModelDefinition } from "@kwiva/core";

import { fkColumn } from "../query/naming";
import { sql } from "../dialect/kysely";
import type { SchemaModule } from "../dialect/kysely";

export interface ColumnSpec {
  name: string;
  type: string;
  primary?: boolean;
  nullable?: boolean;
  unique?: boolean;
  default?: unknown;
  references?: { table: string; column?: string };
  check?: string;
}

export interface TableColumnBuilder {
  primary(): TableColumnBuilder;
  nullable(): TableColumnBuilder;
  unique(): TableColumnBuilder;
  default(value: unknown): TableColumnBuilder;
  references(table: string, column?: string): TableColumnBuilder;
}

function makeColumn(spec: ColumnSpec): TableColumnBuilder {
  const api: TableColumnBuilder = {
    primary: () => {
      spec.primary = true;
      return api;
    },
    nullable: () => {
      spec.nullable = true;
      return api;
    },
    unique: () => {
      spec.unique = true;
      return api;
    },
    default: (value: unknown) => {
      spec.default = value;
      return api;
    },
    references: (table: string, column = "id") => {
      spec.references = { table, column };
      return api;
    },
  };
  return api;
}

export interface TableSpec {
  columns: ColumnSpec[];
}

export function makeTableBuilder(
  spec: TableSpec
): Record<string, (...args: never[]) => TableColumnBuilder> {
  const add = (name: string, type: string): TableColumnBuilder => {
    const column: ColumnSpec = { name, type, nullable: false };
    spec.columns.push(column);
    return makeColumn(column);
  };
  return {
    id: () => {
      const column: ColumnSpec = {
        name: "id",
        type: "uuid",
        primary: true,
        nullable: false,
      };
      spec.columns.push(column);
      return makeColumn(column);
    },
    uuid: (name: string) => add(name, "uuid"),
    string: (name: string) => add(name, "text"),
    text: (name: string) => add(name, "text"),
    integer: (name: string) => add(name, "integer"),
    bigint: (name: string) => add(name, "bigint"),
    float: (name: string) => add(name, "double precision"),
    boolean: (name: string) => add(name, "boolean"),
    date: (name: string) => add(name, "date"),
    time: (name: string) => add(name, "time"),
    timestamp: (name: string) => add(name, "timestamptz"),
    json: (name: string) => add(name, "jsonb"),
  } as Record<string, (...args: never[]) => TableColumnBuilder>;
}

/** Field kind → Postgres column type (kysely-pglite-bunsql.md D10). */
export function columnType(kind: FieldKind): string {
  switch (kind) {
    case "id":
    case "uuid":
      return "uuid";
    case "string":
    case "text":
      return "text";
    case "integer":
      return "integer";
    case "bigint":
      return "bigint";
    case "float":
      return "double precision";
    case "boolean":
      return "boolean";
    case "date":
      return "date";
    case "time":
      return "time";
    case "dateTime":
      return "timestamptz";
    case "enum":
      return "text";
    case "json":
      return "jsonb";
  }
}

function literal(value: unknown): string {
  if (value === null) return "NULL";
  if (typeof value === "boolean") return value ? "TRUE" : "FALSE";
  if (typeof value === "number") return String(value);
  if (typeof value === "bigint") return String(value);
  if (typeof value === "string") return `'${value.replace(/'/g, "''")}'`;
  if (value instanceof Date) return `'${value.toISOString()}'`;
  return `'${JSON.stringify(value).replace(/'/g, "''")}'`;
}

/** Enum CHECK name + definition (`text` + `CHECK (col IN (...))`, D9). */
export function enumCheck(
  table: string,
  column: string,
  values: string[]
): { name: string; definition: string } {
  const name = `${table}_${column}_check`;
  const list = values.map((v) => `'${v.replace(/'/g, "''")}'`).join(", ");
  return { name, definition: `CHECK ((${column} IN (${list})))` };
}

/** Apply one column spec to a Kysely create-table / add-column chain. */
export function applyColumn(
  chain: {
    addColumn(name: string, type: string, build?: (b: never) => never): unknown;
  },
  spec: ColumnSpec
): unknown {
  return chain.addColumn(spec.name, spec.type, ((b: never) => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let c = b as any;
    if (spec.primary === true) c = c.primaryKey();
    if (spec.nullable !== true) c = c.notNull();
    if (spec.unique === true) c = c.unique();
    if (spec.default !== undefined) c = c.defaultTo(spec.default);
    if (spec.references !== undefined)
      c = c.references(
        `${spec.references.table}.${spec.references.column ?? "id"}`
      );
    if (spec.check !== undefined) c = c.check(sql.raw(spec.check));
    return c;
  }) as never);
}

/** IR fields (+ belongsTo FK columns) → column specs. */
export function columnsFromIR(ir: ModelDefinition): ColumnSpec[] {
  const cols: ColumnSpec[] = [];
  for (const field of Object.values(ir.fields)) {
    cols.push({
      name: field.column,
      type: columnType(field.kind),
      ...(field.primaryKey ? { primary: true } : {}),
      ...(field.nullable ? { nullable: true } : {}),
      ...(field.unique ? { unique: true } : {}),
      ...(field.hasDefault ? { default: field.default } : {}),
      ...(field.kind === "enum" && field.enumValues !== undefined
        ? { check: enumCheck("", field.column, field.enumValues).definition }
        : {}),
    });
  }
  for (const relation of Object.values(ir.relations)) {
    if (relation.type !== "belongsTo") continue;
    cols.push({
      name: fkColumn(relation.name),
      type: "uuid",
      ...(relation.nullable ? { nullable: true } : {}),
    });
  }
  return cols;
}

export type { SchemaModule };
