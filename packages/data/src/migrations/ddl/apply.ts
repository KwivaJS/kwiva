// DDL apply — IR→DDL compilation shared by `migrateGenerate` and test
// schema sync, plus the Kysely column-emitter helpers.

import { toSnakeCase } from "@kwiva/core";
import type { FieldKind } from "@kwiva/core";
import type { ModelDefinition } from "@kwiva/core";

import { fkColumn } from "../../query/naming";
import { sql } from "../../dialect/kysely";
import type { SchemaModule } from "../../dialect/kysely";
import type { ColumnSpec } from "./types";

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
