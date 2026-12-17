// Shared table/column emitters — used by the core DSL and model-derived ops.

import { sql } from "../../dialect/kysely";
import { getDatabaseConfig } from "../../dialect/kysely";
import {
  applyColumn,
  assertSpecCapabilities,
  enumCheck,
  enumTypeName,
  modifyAction,
  resolveUuidDefaults,
} from "../ddl/apply";
import { makeTableBuilder } from "../ddl/table-builder";
import type { TableSpec } from "../ddl/types";
import type { AnyDb } from "../runner";
import type { EngineInfo } from "../capability";
import type { ForeignKeyOptions, TableBuilder } from "../define-migration";
import { applyIndexSpec } from "./indexes";
import { exec, identList, literal, quoteIdent, type Schema } from "./sql";

/** Resolve DSL `enum()` values into CHECKs or native enum types. */
export function materializeEnums(
  table: string,
  spec: TableSpec,
  native = false
): void {
  for (const column of spec.columns) {
    if (column.enumValues === undefined) continue;
    if (native) {
      const name = enumTypeName(table, column.name);
      column.enumType = { name, values: [...column.enumValues] };
      column.type = name;
      delete column.check;
    } else if (column.check === undefined) {
      column.check = enumCheck(
        table,
        column.name,
        column.enumValues
      ).definition;
    }
  }
}

/** Whether the active database config opted into native enum types. */
function nativeEnums(): boolean {
  return getDatabaseConfig()?.enums === "native";
}

export function escapeLiteral(text: string): string {
  return literal(text);
}

/** Create any native enum types a spec needs (idempotent). */
export async function ensureEnumTypes(
  db: AnyDb,
  spec: TableSpec
): Promise<void> {
  for (const column of spec.columns) {
    const type = column.enumType;
    if (type === undefined) continue;
    const values = type.values.map(literal).join(", ");
    await exec(
      db,
      `do $$ begin create type ${quoteIdent(type.name)} as enum (${values}); exception when duplicate_object then null; end $$`
    );
  }
}

/** Emit `COMMENT ON COLUMN` for commented specs (Postgres). */
export async function applyComments(
  db: AnyDb,
  table: string,
  spec: TableSpec
): Promise<void> {
  for (const column of spec.columns) {
    if (column.comment === undefined) continue;
    await sql`comment on column ${sql.table(table)}.${sql.ref(column.name)} is ${sql.raw(
      escapeLiteral(column.comment)
    )}`.execute(db);
  }
}

/** Resolve native enums, uuid fallback, and gate per-column features. */
async function prepare(
  db: AnyDb,
  table: string,
  spec: TableSpec,
  engine: EngineInfo | undefined,
  label: string
): Promise<void> {
  materializeEnums(table, spec, nativeEnums());
  resolveUuidDefaults(spec, engine);
  assertSpecCapabilities(engine, spec, label);
  await ensureEnumTypes(db, spec);
}

/** Queue-time `addColumn` body, kept outside `makeSchema` for the size budget. */
export async function applyAddColumn(
  schema: Schema,
  db: AnyDb,
  table: string,
  build: (t: TableBuilder) => void,
  engine?: EngineInfo
): Promise<void> {
  const spec: TableSpec = { columns: [] };
  build(makeTableBuilder(spec));
  await prepare(db, table, spec, engine, `alterTable("${table}")`);
  let alter = schema.alterTable(table);
  for (const column of spec.columns) alter = applyColumn(alter, column);
  await alter.execute();
  await applyComments(db, table, spec);
}

/** Create a table from a fully-resolved spec (columns, FKs, indexes, comments). */
export async function applyTableSpec(
  schema: Schema,
  db: AnyDb,
  table: string,
  spec: TableSpec,
  engine?: EngineInfo
): Promise<void> {
  await prepare(db, table, spec, engine, `createTable("${table}")`);
  const fks = spec.foreignKeys ?? [];
  const deferred = fks.filter((fk) => fk.notValid === true);
  let create = schema.createTable(table);
  for (const column of spec.columns) create = applyColumn(create, column);
  if (spec.primaryKey !== undefined)
    create = create.addPrimaryKeyConstraint(`${table}_pkey`, spec.primaryKey);
  for (const fk of fks.filter((item) => item.notValid !== true)) {
    create = create.addForeignKeyConstraint(
      fk.name,
      fk.columns,
      fk.refTable,
      fk.refColumns,
      (builder: Schema) => {
        let out = builder;
        if (fk.onDelete !== undefined)
          out = out.onDelete(modifyAction(fk.onDelete));
        if (fk.onUpdate !== undefined)
          out = out.onUpdate(modifyAction(fk.onUpdate));
        return out;
      }
    );
  }
  await create.execute();
  for (const fk of deferred) {
    await applyForeignKey(db, table, fk.columns, fk.refTable, fk.refColumns, {
      name: fk.name,
      ...(fk.onDelete !== undefined ? { onDelete: fk.onDelete } : {}),
      ...(fk.onUpdate !== undefined ? { onUpdate: fk.onUpdate } : {}),
      notValid: true,
    });
  }
  for (const index of spec.indexes ?? []) {
    await applyIndexSpec(schema, db, table, index);
  }
  await applyComments(db, table, spec);
}

/** Standalone FK constraint (addForeignKey / addForeignKeyForModel), raw SQL. */
export async function applyForeignKey(
  db: AnyDb,
  table: string,
  columns: string[],
  refTable: string,
  refColumns: string[],
  options: ForeignKeyOptions = {}
): Promise<void> {
  const name = options.name ?? `${columns.join("_")}_fk`;
  const parts = [
    `alter table ${quoteIdent(table)} add constraint ${quoteIdent(name)}`,
    `foreign key (${identList(columns)}) references ${quoteIdent(refTable)} (${identList(refColumns)})`,
  ];
  if (options.onDelete !== undefined)
    parts.push(`on delete ${modifyAction(options.onDelete)}`);
  if (options.onUpdate !== undefined)
    parts.push(`on update ${modifyAction(options.onUpdate)}`);
  if (options.notValid === true) parts.push("not valid");
  await exec(db, parts.join(" "));
}
