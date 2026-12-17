// Schema drift detection (columns, indexes, foreign keys) — model IR vs live.
//
// Every function returns `DdlOp[]`; `generate.ts` orders them into a migration.
// The diff is deliberately conservative: framework columns (timestamps, soft
// delete, the search vector) are never dropped, and only conventionally named
// indexes/foreign keys are removed. Extra tables and unmanaged objects are
// reported, never dropped. Enum/search/pivot drift lives in `drift-relations`.

import type { ModelDefinition, OnDeleteAction } from "@kwivajs/core";

import { boundOf, resolveModel } from "../model/register";
import { fkColumn } from "../query/naming";
import { columnsFromIR } from "./ddl";
import type { DdlOp } from "./diff-ops";
import type {
  LiveColumn,
  LiveForeignKey,
  LiveIndex,
  LiveSchema,
} from "./introspect";
import { normalizeLiveType } from "./introspect";
import { SEARCH_VECTOR_COLUMN } from "./searchable";

export interface DriftModel {
  ir: ModelDefinition;
  table: string;
  name: string;
}

/** Columns the framework manages implicitly; never column-drift dropped. */
const SYSTEM_COLUMNS = new Set([
  "created_at",
  "updated_at",
  "deleted_at",
  SEARCH_VECTOR_COLUMN,
]);

export function sameColumns(a: string[], b: string[]): boolean {
  return a.length === b.length && a.every((value, i) => value === b[i]);
}

export function liveColumns(
  table: string,
  live: LiveSchema
): Map<string, LiveColumn> {
  return new Map(
    live.columns
      .filter((column) => column.table === table)
      .map((column) => [column.column, column])
  );
}

export function boundTable(name: string): string | undefined {
  try {
    return boundOf(resolveModel(name))?.table;
  } catch {
    return undefined;
  }
}

// ---------------------------------------------------------------------------
// Columns
// ---------------------------------------------------------------------------

interface ColumnDrift {
  changes: DdlOp[];
  drops: DdlOp[];
}

function columnChange(
  table: string,
  name: string,
  specType: string,
  nullable: boolean,
  live: LiveColumn
): DdlOp | undefined {
  const change: { type?: string; nullable?: boolean; using?: string } = {};
  const previous: { type?: string; nullable?: boolean; using?: string } = {};
  const liveType = normalizeLiveType(live.type);
  if (liveType !== "user-defined" && liveType !== specType) {
    change.type = specType;
    change.using = `"${name}"::${specType}`;
    previous.type = liveType;
    previous.using = `"${name}"::${liveType}`;
  }
  if (live.nullable !== nullable) {
    change.nullable = nullable;
    previous.nullable = live.nullable;
  }
  if (Object.keys(change).length === 0) return undefined;
  return { kind: "alterColumn", table, column: name, change, previous };
}

export function columnDrift(
  table: string,
  ir: ModelDefinition,
  live: LiveSchema
): ColumnDrift {
  const changes: DdlOp[] = [];
  const expected = columnsFromIR(ir);
  const liveCols = liveColumns(table, live);
  for (const spec of expected) {
    const found = liveCols.get(spec.name);
    if (found === undefined) {
      changes.push({ kind: "addColumn", table, column: spec });
      continue;
    }
    const op = columnChange(
      table,
      spec.name,
      spec.type,
      spec.nullable === true,
      found
    );
    if (op !== undefined) changes.push(op);
  }
  const managed = new Set([
    ...expected.map((spec) => spec.name),
    ...SYSTEM_COLUMNS,
  ]);
  const drops: DdlOp[] = [];
  for (const name of liveCols.keys()) {
    if (!managed.has(name))
      drops.push({ kind: "dropColumn", table, column: name });
  }
  return { changes, drops };
}

// ---------------------------------------------------------------------------
// Indexes
// ---------------------------------------------------------------------------

function wantedIndexes(
  table: string,
  ir: ModelDefinition,
  fresh = false
): Map<string, { columns: string[]; unique: boolean }> {
  const wanted = new Map<string, { columns: string[]; unique: boolean }>();
  for (const index of ir.indexes) {
    const name =
      index.name ??
      `${table}_${index.columns.join("_")}_${index.unique ? "uniq" : "idx"}`;
    wanted.set(name, { columns: [...index.columns], unique: index.unique });
  }
  for (const field of Object.values(ir.fields)) {
    if (field.primaryKey) continue;
    // A fresh table's column-level `.unique()` already creates the constraint.
    if (field.unique && !fresh) {
      const name = `${table}_${field.column}_uniq`;
      if (!wanted.has(name))
        wanted.set(name, { columns: [field.column], unique: true });
      continue;
    }
    if (!field.indexed) continue;
    const name = `${table}_${field.column}_idx`;
    if (!wanted.has(name))
      wanted.set(name, { columns: [field.column], unique: false });
  }
  return wanted;
}

function conventionalIndex(table: string, index: LiveIndex): boolean {
  return (
    index.name.startsWith(`${table}_`) &&
    (index.name.endsWith("_idx") || index.name.endsWith("_uniq"))
  );
}

export function indexDrift(
  table: string,
  ir: ModelDefinition,
  live: LiveSchema,
  fresh = false
): DdlOp[] {
  const wanted = wantedIndexes(table, ir, fresh);
  const liveIndexes = live.indexes.filter((index) => index.table === table);
  const operations: DdlOp[] = [];
  for (const [name, want] of wanted) {
    const named = liveIndexes.find((index) => index.name === name);
    const namedMatches =
      named !== undefined &&
      sameColumns(named.columns, want.columns) &&
      named.unique === want.unique;
    if (named !== undefined && !namedMatches) {
      operations.push({
        kind: "dropIndex",
        table,
        name,
        columns: named.columns,
        unique: named.unique,
      });
    }
    const satisfied = liveIndexes.some(
      (index) =>
        sameColumns(index.columns, want.columns) &&
        index.unique === want.unique &&
        index.name !== name
    );
    if (!namedMatches && !satisfied)
      operations.push({
        kind: "addIndex",
        table,
        columns: want.columns,
        unique: want.unique,
        name,
      });
  }
  for (const index of liveIndexes) {
    if (!conventionalIndex(table, index)) continue;
    const wantedByName = wanted.get(index.name);
    const wantedSemantically = [...wanted.values()].some(
      (want) =>
        sameColumns(index.columns, want.columns) && index.unique === want.unique
    );
    if (wantedByName === undefined && !wantedSemantically)
      operations.push({
        kind: "dropIndex",
        table,
        name: index.name,
        columns: index.columns,
        unique: index.unique,
      });
  }
  return operations;
}

// ---------------------------------------------------------------------------
// Foreign keys
// ---------------------------------------------------------------------------

interface ExpectedForeignKey {
  column: string;
  refTable: string;
  refColumn: string;
  name: string;
  onDelete?: OnDeleteAction;
}

function expectedForeignKeys(
  table: string,
  ir: ModelDefinition
): ExpectedForeignKey[] {
  const expected: ExpectedForeignKey[] = [];
  for (const relation of Object.values(ir.relations)) {
    if (relation.type !== "belongsTo") continue;
    const refTable = boundTable(relation.target);
    if (refTable === undefined) continue;
    const column = relation.foreignKey ?? fkColumn(relation.name);
    expected.push({
      column,
      refTable,
      refColumn: relation.localKey ?? "id",
      name: `${table}_${column}_fk`,
      ...(relation.onDelete !== undefined
        ? { onDelete: relation.onDelete }
        : {}),
    });
  }
  return expected;
}

function matchesForeignKey(
  live: LiveForeignKey,
  expected: ExpectedForeignKey
): boolean {
  return (
    sameColumns(live.columns, [expected.column]) &&
    live.refTable === expected.refTable &&
    sameColumns(live.refColumns, [expected.refColumn])
  );
}

export function foreignKeyDrift(
  table: string,
  ir: ModelDefinition,
  live: LiveSchema
): DdlOp[] {
  const expected = expectedForeignKeys(table, ir);
  const liveFks = live.foreignKeys.filter((fk) => fk.table === table);
  const operations: DdlOp[] = [];
  for (const want of expected) {
    if (liveFks.some((fk) => matchesForeignKey(fk, want))) continue;
    operations.push({
      kind: "addForeignKey",
      table,
      columns: [want.column],
      refTable: want.refTable,
      refColumns: [want.refColumn],
      name: want.name,
      ...(want.onDelete !== undefined ? { onDelete: want.onDelete } : {}),
    });
  }
  for (const liveFk of liveFks) {
    if (expected.some((want) => matchesForeignKey(liveFk, want))) continue;
    if (liveFk.name !== `${table}_${liveFk.columns.join("_")}_fk`) continue;
    operations.push({
      kind: "dropForeignKey",
      table,
      columns: liveFk.columns,
      refTable: liveFk.refTable,
      refColumns: liveFk.refColumns,
      name: liveFk.name,
      ...(liveFk.onDelete !== undefined ? { onDelete: liveFk.onDelete } : {}),
    });
  }
  return operations;
}
