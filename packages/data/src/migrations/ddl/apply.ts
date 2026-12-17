// DDL apply — IR→DDL compilation shared by `migrateGenerate` and test
// schema sync, plus the Kysely column-emitter helpers.

import { toSnakeCase } from "@kwivajs/core";
import type { FieldKind, ModelDefinition, OnDeleteAction } from "@kwivajs/core";

import { fkColumn } from "../../query/naming";
import { sql } from "../../dialect/kysely";
import type { SchemaModule } from "../../dialect/kysely";
import { requireCapability } from "../capability";
import type { EngineInfo } from "../capability";
import type { ColumnSpec, TableSpec } from "./types";

/** Data types Kysely can render natively; anything else goes through raw SQL. */
const KNOWN_DATA_TYPES = new Set([
  "uuid",
  "text",
  "integer",
  "bigint",
  "double precision",
  "boolean",
  "date",
  "time",
  "timestamptz",
  "jsonb",
]);

/** Field kind → Postgres column type (kysely-pglite-bunsql.md D10). */
export function columnType(kind: FieldKind, dimensions?: number): string {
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
    case "vector":
      return dimensions !== undefined ? `vector(${dimensions})` : "vector";
  }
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

/** Conventional native enum type name for a table column. */
export function enumTypeName(table: string, column: string): string {
  return `${table}_${column}_enum`;
}

/** Kwiva's camel-cased referential actions → Kysely's SQL spellings. */
export function modifyAction(
  action: OnDeleteAction
): "cascade" | "restrict" | "set null" | "no action" {
  switch (action) {
    case "cascade":
      return "cascade";
    case "restrict":
      return "restrict";
    case "setNull":
      return "set null";
    case "noAction":
      return "no action";
  }
}

function dataTypeOf(spec: ColumnSpec): unknown {
  if (spec.enumType !== undefined) return sql.raw(spec.type);
  return KNOWN_DATA_TYPES.has(spec.type) ? spec.type : sql.raw(spec.type);
}

/** Apply one column spec to a Kysely create-table / add-column chain. */
export function applyColumn(
  chain: {
    addColumn(
      name: string,
      type: unknown,
      build?: (b: never) => never
    ): unknown;
  },
  spec: ColumnSpec
): unknown {
  return chain.addColumn(spec.name, dataTypeOf(spec), ((b: never) => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let c = b as any;
    if (spec.primary === true) c = c.primaryKey();
    if (spec.nullable !== true) c = c.notNull();
    if (spec.unique === true) c = c.unique();
    if (spec.identity === "always") c = c.generatedAlwaysAsIdentity();
    else if (spec.identity === "byDefault")
      c = c.generatedByDefaultAsIdentity();
    if (spec.default !== undefined) c = c.defaultTo(spec.default);
    if (spec.defaultRaw !== undefined)
      c = c.defaultTo(sql.raw(spec.defaultRaw));
    if (spec.references !== undefined) {
      c = c.references(
        `${spec.references.table}.${spec.references.column ?? "id"}`
      );
      if (spec.onDelete !== undefined)
        c = c.onDelete(modifyAction(spec.onDelete));
      if (spec.onUpdate !== undefined)
        c = c.onUpdate(modifyAction(spec.onUpdate));
    }
    if (spec.check !== undefined) c = c.check(sql.raw(spec.check));
    return c;
  }) as never);
}

/** Gate a table spec's per-column engine features before emitting SQL. */
export function assertSpecCapabilities(
  engine: EngineInfo | undefined,
  spec: TableSpec,
  label: string
): void {
  if (engine === undefined) return;
  for (const column of spec.columns) {
    if (column.requires === undefined) continue;
    requireCapability(
      engine,
      column.requires,
      `${label} column "${column.name}"`
    );
  }
}

/** PG <18 has no `uuidv7()`; fall back to `gen_random_uuid()` (PG13+). */
export function resolveUuidDefaults(
  spec: TableSpec,
  engine?: EngineInfo
): void {
  if (engine === undefined || engine.major >= 18) return;
  for (const column of spec.columns) {
    if (column.defaultRaw === "uuidv7()")
      column.defaultRaw = "gen_random_uuid()";
  }
}

/** IR fields (+ belongsTo FK columns) → column specs. */
export function columnsFromIR(ir: ModelDefinition): ColumnSpec[] {
  const cols: ColumnSpec[] = [];
  for (const field of Object.values(ir.fields)) {
    cols.push({
      name: field.column,
      type: columnType(field.kind, field.dimensions),
      ...(field.primaryKey ? { primary: true } : {}),
      ...(field.nullable ? { nullable: true } : {}),
      ...(field.unique ? { unique: true } : {}),
      ...(field.hasDefault ? { default: field.default } : {}),
      ...(field.kind === "vector"
        ? { requires: { minMajor: 9, extensions: ["vector"] } }
        : {}),
      ...(field.kind === "enum" && field.enumValues !== undefined
        ? {
            check: enumCheck("", field.column, field.enumValues).definition,
            enumValues: [...field.enumValues],
          }
        : {}),
    });
  }
  for (const relation of Object.values(ir.relations)) {
    if (relation.type === "belongsTo") {
      cols.push({
        name: fkColumn(relation.name),
        type: "uuid",
        ...(relation.nullable ? { nullable: true } : {}),
      });
    } else if (relation.type === "morphTo") {
      cols.push({
        name: fkColumn(relation.name),
        type: "uuid",
        nullable: true,
      });
      cols.push({
        name: `${toSnakeCase(relation.name)}_type`,
        type: "text",
        nullable: true,
      });
    }
  }
  return cols;
}

export type { SchemaModule };
