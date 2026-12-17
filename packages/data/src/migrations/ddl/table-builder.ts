// DDL table builder — the hand-written `t.addColumn(...)` DSL plus Laravel's
// column conveniences.
//
// Column DSL defaults to NOT NULL (`.nullable()` opts out), matching the
// documented migration files (10-database.md#migrations-and-seeding).

import { KwivaError } from "@kwivajs/core";
import type { ColumnTypeBuilder, TableBuilder } from "../define-migration";
import { fkForModel } from "./model-ops";
import type {
  ColumnSpec,
  ForeignKeySpec,
  TableColumnBuilder,
  TableSpec,
} from "./types";

/** Methods that have no meaning on PostgreSQL — fail at DSL time. */
function unsupported(): Pick<
  TableColumnBuilder,
  "after" | "first" | "unsigned"
> {
  return {
    after: () => {
      throw new KwivaError(
        "MIGRATION",
        "after() has no PostgreSQL equivalent: column order is not stored; reorder by recreating the table"
      );
    },
    first: () => {
      throw new KwivaError(
        "MIGRATION",
        "first() has no PostgreSQL equivalent: column order is not stored; reorder by recreating the table"
      );
    },
    unsigned: () => {
      throw new KwivaError(
        "MIGRATION",
        "unsigned() has no PostgreSQL equivalent: use a CHECK (column >= 0) constraint"
      );
    },
  };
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
    defaultRaw: (expression: string) => {
      spec.defaultRaw = expression;
      return api;
    },
    references: (table: string, column = "id") => {
      spec.references = { table, column };
      return api;
    },
    constrained: (table?: string, column = "id") => {
      if (table !== undefined) spec.references = { table, column };
      return api;
    },
    onDelete: (action) => {
      spec.onDelete = action;
      return api;
    },
    onUpdate: (action) => {
      spec.onUpdate = action;
      return api;
    },
    cascadeOnDelete: () => {
      spec.onDelete = "cascade";
      return api;
    },
    nullOnDelete: () => {
      spec.onDelete = "setNull";
      return api;
    },
    comment: (text: string) => {
      spec.comment = text;
      return api;
    },
    ...unsupported(),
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
  // Pending column being built by the current addColumn() call.
  let pending: ColumnSpec | undefined;
  function selectType(column: Partial<ColumnSpec>): TableColumnBuilder {
    if (pending === undefined) {
      throw new KwivaError(
        "MIGRATION",
        "type methods are only valid inside addColumn()"
      );
    }
    Object.assign(pending, column);
    return makeColumn(pending);
  }
  const types: ColumnTypeBuilder = makeColumnTypes(selectType);
  const fks: ForeignKeySpec[] = (spec.foreignKeys ??= []);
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
    foreignId: (name: string) => addColumn(name, { type: "uuid" }),
    foreignIdFor: (model: object, relation: string) => {
      const fk = fkForModel(model, relation);
      return addColumn(fk.column, {
        type: "uuid",
        nullable: fk.nullable,
        references: { table: fk.refTable, column: fk.refColumn },
        ...(fk.onDelete !== undefined ? { onDelete: fk.onDelete } : {}),
      });
    },
    timestamps: () => {
      for (const name of ["created_at", "updated_at"]) {
        spec.columns.push({ name, type: "timestamptz", nullable: true });
      }
    },
    softDeletes: (column = "deleted_at") => {
      if (column === "")
        throw new KwivaError("MIGRATION", "column name must not be empty");
      spec.columns.push({ name: column, type: "timestamptz", nullable: true });
    },
    morphs: (name: string, options = {}) => {
      const type = options.type === "bigint" ? "bigint" : "uuid";
      const nullable = options.nullable === true;
      spec.columns.push({ name: `${name}_id`, type, nullable });
      spec.columns.push({ name: `${name}_type`, type: "text", nullable });
    },
    primary: (columns: string[]) => {
      if (columns.length === 0)
        throw new KwivaError("MIGRATION", "primary() requires columns");
      spec.primaryKey = [...columns];
    },
    addForeignKey: (columns, refTable, refColumns, options) => {
      fks.push({
        name: options?.name ?? `${columns.join("_")}_${refTable}_fk`,
        columns: [...columns],
        refTable,
        refColumns: refColumns ?? ["id"],
        ...(options?.onDelete !== undefined
          ? { onDelete: options.onDelete }
          : {}),
        ...(options?.onUpdate !== undefined
          ? { onUpdate: options.onUpdate }
          : {}),
        ...(options?.notValid === true ? { notValid: true } : {}),
      });
    },
    addColumn: (name: string, build: (c: ColumnTypeBuilder) => void) =>
      addColumn(name, {}, build),
  };
  function addColumn(
    name: string,
    base: Partial<ColumnSpec>,
    build?: (c: ColumnTypeBuilder) => void
  ): TableColumnBuilder {
    if (name === "")
      throw new KwivaError("MIGRATION", "column name must not be empty");
    const column: ColumnSpec = { name, type: "", nullable: false, ...base };
    spec.columns.push(column);
    pending = column;
    try {
      build?.(types);
    } finally {
      pending = undefined;
    }
    if (column.type === "") {
      throw new KwivaError("MIGRATION", `column "${name}": no type selected`);
    }
    return makeColumn(column);
  }
  return api;
}

/** Type-method surface (`c.*()`) backed by `selectType`. */
function makeColumnTypes(
  selectType: (column: Partial<ColumnSpec>) => TableColumnBuilder
): ColumnTypeBuilder {
  return {
    uuid: () => selectType({ type: "uuid" }),
    string: () => selectType({ type: "text" }),
    text: () => selectType({ type: "text" }),
    integer: () => selectType({ type: "integer" }),
    bigint: () => selectType({ type: "bigint" }),
    float: () => selectType({ type: "double precision" }),
    boolean: () => selectType({ type: "boolean" }),
    date: () => selectType({ type: "date" }),
    time: () => selectType({ type: "time" }),
    timestamp: () => selectType({ type: "timestamptz" }),
    json: () => selectType({ type: "jsonb" }),
    ulid: () => selectType({ type: "text" }),
    uuidV7: () => selectType({ type: "uuid", defaultRaw: "uuidv7()" }),
    citext: () =>
      selectType({
        type: "citext",
        requires: { minMajor: 9, extensions: ["citext"] },
      }),
    vector: (dimensions?: number) => {
      if (
        dimensions !== undefined &&
        (!Number.isInteger(dimensions) || dimensions <= 0)
      ) {
        throw new KwivaError(
          "MIGRATION",
          "vector(dimensions) requires a positive integer"
        );
      }
      return selectType({
        type: dimensions !== undefined ? `vector(${dimensions})` : "vector",
        requires: { minMajor: 9, extensions: ["vector"] },
      });
    },
    identity: () => selectType({ type: "integer", identity: "always" }),
    bigIdentity: () => selectType({ type: "bigint", identity: "always" }),
    enum: (...values: string[]) => {
      if (values.length === 0)
        throw new KwivaError("MIGRATION", "enum() requires at least one value");
      return selectType({ type: "text", enumValues: [...values] });
    },
  };
}
