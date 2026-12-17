// Schema drift detection (enum CHECKs, search, pivots) + per-model ordering.
//
// Split from `drift.ts` to respect the file budget; the column/index/FK diff
// lives there. `modelDrift` is the single ordered entry point used by
// `migrateGenerate`: adds/alters before index/FK creation, drops after the
// objects that depend on them.

import { toSnakeCase } from "@kwivajs/core";
import type { ModelDefinition } from "@kwivajs/core";
import pluralize from "pluralize";

import { fkColumn, pivotTable } from "../query/naming";
import type { DdlOp } from "./diff-ops";
import type { LiveSchema } from "./introspect";
import {
  boundTable,
  columnDrift,
  foreignKeyDrift,
  indexDrift,
  liveColumns,
  type DriftModel,
} from "./drift";
import { checkMatches, checkValues } from "./render";
import { SEARCH_VECTOR_COLUMN, searchIndexName } from "./searchable";

function sameSet(a: string[], b: string[]): boolean {
  return (
    a.length === b.length &&
    a.every((value) => b.includes(value)) &&
    b.every((value) => a.includes(value))
  );
}

// ---------------------------------------------------------------------------
// Enum CHECKs
// ---------------------------------------------------------------------------

export function checkDrift(
  table: string,
  ir: ModelDefinition,
  live: LiveSchema
): DdlOp[] {
  const operations: DdlOp[] = [];
  const liveCols = liveColumns(table, live);
  for (const field of Object.values(ir.fields)) {
    if (field.kind !== "enum" || field.enumValues === undefined) continue;
    const found = liveCols.get(field.column);
    if (found?.type === "USER-DEFINED") {
      const liveEnum = live.enums.find((item) => item.name === found.udtName);
      if (liveEnum === undefined) continue;
      const missing = field.enumValues.filter(
        (value) => !liveEnum.values.includes(value)
      );
      if (missing.length > 0)
        operations.push({
          kind: "rewriteCheck",
          table,
          column: field.column,
          values: [...field.enumValues],
          from: [...liveEnum.values],
        });
      continue;
    }
    const expected = `${table}_${field.column}_check`;
    const liveCheck = live.checks.find(
      (check) => check.table === table && check.name === expected
    );
    const liveValues =
      liveCheck !== undefined ? checkValues(liveCheck.definition) : undefined;
    const drifted =
      liveCheck === undefined ||
      (liveValues !== undefined
        ? !sameSet(liveValues, field.enumValues)
        : !checkMatches(liveCheck.definition, field.enumValues));
    if (!drifted) continue;
    operations.push({
      kind: "rewriteCheck",
      table,
      column: field.column,
      values: [...field.enumValues],
      ...(liveValues !== undefined ? { from: liveValues } : {}),
    });
  }
  return operations;
}

// ---------------------------------------------------------------------------
// Search vector / GIN index
// ---------------------------------------------------------------------------

export function searchDrift(
  table: string,
  ir: ModelDefinition,
  live: LiveSchema
): DdlOp[] {
  const search = ir.options.search;
  const hasVector = live.columns.some(
    (column) => column.table === table && column.column === SEARCH_VECTOR_COLUMN
  );
  const hasIndex = live.indexes.some(
    (index) => index.table === table && index.name === searchIndexName(table)
  );
  if (search === undefined) {
    return hasVector || hasIndex ? [{ kind: "dropSearchable", table }] : [];
  }
  if (!hasVector)
    return [
      {
        kind: "searchable",
        table,
        fields: search.fields,
        ...(search.language !== undefined ? { language: search.language } : {}),
      },
    ];
  if (!hasIndex)
    return [{ kind: "addSearchIndex", table, name: searchIndexName(table) }];
  return [];
}

// ---------------------------------------------------------------------------
// Pivot tables
// ---------------------------------------------------------------------------

interface PivotWantedColumn {
  name: string;
  ref?: string;
}

interface PivotWanted {
  columns: Map<string, PivotWantedColumn>;
  primary: Set<string>;
}

function pivotWanted(models: DriftModel[]): Map<string, PivotWanted> {
  const wanted = new Map<string, PivotWanted>();
  for (const model of models) {
    for (const relation of Object.values(model.ir.relations)) {
      const targetTable = boundTable(relation.target);
      if (targetTable === undefined) continue;
      if (relation.type !== "manyToMany" && relation.type !== "morphToMany")
        continue;
      const morph = relation.type === "morphToMany";
      const morphName = relation.morphName ?? relation.name;
      const table = morph
        ? (relation.through ?? pluralize(morphName))
        : (relation.through ?? pivotTable(model.table, targetTable));
      const parent = morph
        ? fkColumn(morphName)
        : `${pluralize.singular(model.table)}_id`;
      const target = `${pluralize.singular(targetTable)}_id`;
      const entry: PivotWanted = wanted.get(table) ?? {
        columns: new Map(),
        primary: new Set(),
      };
      entry.columns.set(parent, { name: parent, ref: model.table });
      entry.columns.set(target, { name: target, ref: targetTable });
      if (morph)
        entry.columns.set(`${toSnakeCase(morphName)}_type`, {
          name: `${toSnakeCase(morphName)}_type`,
        });
      entry.primary.add(parent);
      entry.primary.add(target);
      wanted.set(table, entry);
    }
  }
  return wanted;
}

/** Pivot tables implied by the models' pivot relations. */
export function pivotTables(models: DriftModel[]): string[] {
  return [...pivotWanted(models).keys()];
}

export function pivotDrift(models: DriftModel[], live: LiveSchema): DdlOp[] {
  const wanted = pivotWanted(models);
  const liveTables = new Set(live.columns.map((column) => column.table));
  const operations: DdlOp[] = [];
  for (const [table, entry] of wanted) {
    if (!liveTables.has(table)) {
      operations.push({
        kind: "createPivot",
        table,
        columns: [...entry.columns.values()].map((column) => ({
          name: column.name,
          ...(column.ref !== undefined
            ? {
                references: { table: column.ref },
                onDelete: "cascade" as const,
              }
            : {}),
        })),
        primary: [...entry.primary],
      });
      continue;
    }
    const existing = new Set(
      live.columns
        .filter((column) => column.table === table)
        .map((column) => column.column)
    );
    for (const column of entry.columns.values()) {
      if (existing.has(column.name)) continue;
      operations.push({
        kind: "addColumn",
        table,
        column: {
          name: column.name,
          type: column.ref !== undefined ? "uuid" : "text",
        },
      });
    }
  }
  return operations;
}

/** Ordered drift for one model whose table either exists or is created first. */
export function modelDrift(
  model: DriftModel,
  live: LiveSchema,
  exists: boolean
): DdlOp[] {
  const table = model.table;
  if (!exists) {
    return [
      ...searchDrift(table, model.ir, live),
      ...indexDrift(table, model.ir, live, true),
      ...foreignKeyDrift(table, model.ir, live),
    ];
  }
  const columns = columnDrift(table, model.ir, live);
  return [
    ...columns.changes,
    ...indexDrift(table, model.ir, live),
    ...foreignKeyDrift(table, model.ir, live),
    ...checkDrift(table, model.ir, live),
    ...searchDrift(table, model.ir, live),
    ...columns.drops,
  ];
}
