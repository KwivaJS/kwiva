// Model-derived migration ops — resolve `defineModel` IR into DDL specs.
//
// Reading IR at migration time is deliberate: it keeps generated migrations
// short and matches the model's declared storage contract. A migration that
// has been applied is immutable; do not change an old model and expect its
// already-applied migration to follow.

import { KwivaError } from "@kwivajs/core";
import type { ModelDefinition } from "@kwivajs/core";

import { boundOf, resolveModel } from "../../model/register";
import { fkColumn, indexName } from "../../query/naming";
import { columnsFromIR, enumCheck } from "./apply";
import type { ForeignKeySpec, IndexSpec, TableSpec } from "./types";

export interface ModelInfo {
  readonly name: string;
  readonly table: string;
  readonly ir: ModelDefinition;
}

/** Resolve a registered model to its const name, table and IR. */
export function modelInfo(model: object): ModelInfo {
  const bound = boundOf(model);
  if (
    bound === undefined ||
    bound.name === undefined ||
    bound.table === undefined
  ) {
    throw new KwivaError(
      "MIGRATION",
      "model is not bound — pass a discovered model (or defineModel({ name })) to a model-derived migration op"
    );
  }
  return { name: bound.name, table: bound.table, ir: bound.ir };
}

/** IR columns + enum CHECKs for `createTableForModel`. */
export function specForModel(model: object): {
  table: string;
  spec: TableSpec;
} {
  const info = modelInfo(model);
  const spec: TableSpec = { columns: columnsFromIR(info.ir) };
  for (const column of spec.columns) {
    if (column.enumValues !== undefined && column.check === undefined) {
      column.check = enumCheck(
        info.table,
        column.name,
        column.enumValues
      ).definition;
    }
  }
  return { table: info.table, spec };
}

/** FK details for a model's `belongsTo` relation. */
export function fkForModel(
  model: object,
  relation: string
): {
  table: string;
  column: string;
  refTable: string;
  refColumn: string;
  nullable: boolean;
  onDelete?: ForeignKeySpec["onDelete"];
  name: string;
} {
  const info = modelInfo(model);
  const found = info.ir.relations[relation];
  if (found === undefined || found.type !== "belongsTo") {
    throw new KwivaError(
      "MIGRATION",
      `model "${info.name}" has no belongsTo relation "${relation}"`
    );
  }
  const target = boundOf(resolveModel(found.target));
  if (target?.table === undefined) {
    throw new KwivaError(
      "MIGRATION",
      `relation "${relation}" targets unbound model "${found.target}"`
    );
  }
  const column = found.foreignKey ?? fkColumn(found.name);
  return {
    table: info.table,
    column,
    refTable: target.table,
    refColumn: found.localKey ?? "id",
    nullable: found.nullable,
    ...(found.onDelete !== undefined ? { onDelete: found.onDelete } : {}),
    name: `${info.table}_${column}_fk`,
  };
}

/** Declared indexes (IR `index()` / field flags) for a model. */
export function indexesForModel(
  model: object,
  columns?: string[],
  unique = false
): IndexSpec[] {
  const info = modelInfo(model);
  const declared: IndexSpec[] = info.ir.indexes.map((index) => ({
    name: index.name ?? indexName(info.table, index.columns, index.unique),
    columns: index.columns,
    ...(index.unique ? { unique: true } : {}),
  }));
  if (columns !== undefined && columns.length > 0) {
    declared.push({
      name: indexName(info.table, columns, unique),
      columns,
      unique,
    });
  }
  return declared;
}

/** Search fields and regconfig declared on the model IR. */
export function searchForModel(model: object): {
  fields: NonNullable<ModelDefinition["options"]["search"]>["fields"];
  language?: string;
} {
  const info = modelInfo(model);
  const search = info.ir.options.search;
  if (search === undefined || search.fields.length === 0) {
    throw new KwivaError(
      "MIGRATION",
      `model "${info.name}" declares no searchable fields`
    );
  }
  return {
    fields: search.fields,
    ...(search.language !== undefined ? { language: search.language } : {}),
  };
}
