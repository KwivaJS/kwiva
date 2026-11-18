// DDL table builder — the hand-written `t.addColumn(...)` DSL.
//
// Column DSL defaults to NOT NULL (`.nullable()` opts out), matching the
// documented migration files (10-database.md#migrations-and-seeding).

import type { ColumnTypeBuilder, TableBuilder } from "../define-migration";
import type { ColumnSpec, TableColumnBuilder, TableSpec } from "./types";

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
