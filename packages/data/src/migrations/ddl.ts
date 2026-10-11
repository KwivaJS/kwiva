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
import type { ColumnTypeBuilder, TableBuilder } from "./define-migration";

export interface ColumnSpec {
  name: string;
  type: string;
  primary?: boolean;
  nullable?: boolean;
  unique?: boolean;
  default?: unknown;
  references?: { table: string; column?: string };
  check?: string;
  comment?: string;
  enumValues?: string[];
}

export interface ColumnSpec {
  name: string;
  type: string;
  primary?: boolean;
  nullable?: boolean;
  unique?: boolean;
  default?: unknown;
  references?: { table: string; column?: string };
  check?: string;
  comment?: string;
  enumValues?: string[];
}

export interface TableColumnBuilder {
  primary(): TableColumnBuilder;
  nullable(): TableColumnBuilder;
  unique(): TableColumnBuilder;
  default(value: unknown): TableColumnBuilder;
  references(table: string, column?: string): TableColumnBuilder;
  comment(text: string): TableColumnBuilder;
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
    comment: (text: string) => {
      spec.comment = text;
      return api;
    },
  };
  return api;
}

export interface TableSpec {
  columns: ColumnSpec[];
}

/**
 * Name-first table builder: `t.addColumn("title", (c) => c.string().unique())`.
 * Exactly one type-method per column (throws on zero or duplicate selection).
 * `t.id()` is the uuid-PK shorthand; `t.timestamps()` / `t.softDeletes()`
 * add nullable Laravel-style columns (backfill-safe on populated tables).
 */
export function makeTableBuilder(spec: TableSpec): TableBuilder {
  const types: ColumnTypeBuilder = {
    uuid: () => {
      const column: ColumnSpec = { name: "", type: "uuid", nullable: false };
      return selectType(column);
    },
    string: () => {
      const column: ColumnSpec = { name: "", type: "text", nullable: false };
      return selectType(column);
    },
    text: () => {
      const column: ColumnSpec = { name: "", type: "text", nullable: false };
      return selectType(column);
    },
    integer: () => {
      const column: ColumnSpec = { name: "", type: "integer", nullable: false };
      return selectType(column);
    },
    bigint: () => {
      const column: ColumnSpec = { name: "", type: "bigint", nullable: false };
      return selectType(column);
    },
    float: () => {
      const column: ColumnSpec = {
        name: "",
        type: "double precision",
        nullable: false,
      };
      return selectType(column);
    },
    boolean: () => {
      const column: ColumnSpec = { name: "", type: "boolean", nullable: false };
      return selectType(column);
    },
    date: () => {
      const column: ColumnSpec = { name: "", type: "date", nullable: false };
      return selectType(column);
    },
    time: () => {
      const column: ColumnSpec = { name: "", type: "time", nullable: false };
      return selectType(column);
    },
    timestamp: () => {
      const column: ColumnSpec = {
        name: "",
        type: "timestamptz",
        nullable: false,
      };
      return selectType(column);
    },
    json: () => {
      const column: ColumnSpec = { name: "", type: "jsonb", nullable: false };
      return selectType(column);
    },
    ulid: () => {
      const column: ColumnSpec = { name: "", type: "text", nullable: false };
      return selectType(column);
    },
    enum: (...values: string[]) => {
      if (values.length === 0)
        throw new Error("enum() requires at least one value");
      const column: ColumnSpec = {
        name: "",
        type: "text",
        nullable: false,
        enumValues: [...values],
      };
      return selectType(column);
    },
  };
  // Pending column being built by the current addColumn() call.
  let pending: ColumnSpec | undefined;
  function selectType(column: ColumnSpec): TableColumnBuilder {
    if (pending === undefined) {
      throw new Error("type methods are only valid inside addColumn()");
    }
    pending.type = column.type;
    if (column.enumValues !== undefined) {
      pending.enumValues = column.enumValues;
    }
    return makeColumn(pending);
  }
  const api: TableBuilder = {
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
    timestamps: () => {
      for (const name of ["created_at", "updated_at"]) {
        spec.columns.push({ name, type: "timestamptz", nullable: true });
      }
    },
    softDeletes: (column = "deleted_at") => {
      if (column === "") throw new Error("column name must not be empty");
      spec.columns.push({ name: column, type: "timestamptz", nullable: true });
    },
    addColumn: (name: string, build: (c: ColumnTypeBuilder) => void) => {
      if (name === "") throw new Error("column name must not be empty");
      const column: ColumnSpec = { name, type: "", nullable: false };
      spec.columns.push(column);
      pending = column;
      try {
        build(types);
      } finally {
        pending = undefined;
      }
      if (column.type === "") {
        throw new Error(`column "${name}": no type selected`);
      }
    },
  };
  return api;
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

/** Enum CHECK name + bare boolean expression (`text` + CHECK, D9).
 * The `CHECK (...)` wrapper is added by the emitter (Kysely's `.check()`),
 * so the definition stays a plain expression for drift comparison. */
export function enumCheck(
  table: string,
  column: string,
  values: string[]
): { name: string; definition: string } {
  const name = `${table}_${column}_check`;
  const list = values.map((v) => `'${v.replace(/'/g, "''")}'`).join(", ");
  return { name, definition: `(${column} IN (${list}))` };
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
        ? {
            check: enumCheck("", field.column, field.enumValues).definition,
            enumValues: [...field.enumValues],
          }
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
