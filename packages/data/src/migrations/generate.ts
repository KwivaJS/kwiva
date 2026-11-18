// IR drift — diff registered models against the live schema.
//
// Returns operations + a `defineMigration` file source (file writing is the
// CLI's job at M8). Extra live objects are reported, never dropped.

import type { ModelDefinition } from "@kwiva/core";

import type { BoundModel } from "../model/types";
import { boundOf } from "../model/register";
import { columnsFromIR, enumCheck } from "./ddl";
import { introspect } from "./introspect";
import { checkMatches, renderMigration } from "./render";
import type { DdlOp } from "./render";
import { dbOrAmbient, MIGRATIONS_TABLE } from "./runner";
import type { AnyDb } from "./runner";
import { SEARCH_VECTOR_COLUMN, searchIndexName } from "./searchable";

type LiveSchema = Awaited<ReturnType<typeof introspect>>;

/** Index drift for one model (IR-declared + field flags) vs the live schema. */
function indexDrift(
  table: string,
  ir: ModelDefinition,
  live: LiveSchema
): DdlOp[] {
  const wanted = new Map<string, { columns: string[]; unique: boolean }>();
  for (const index of ir.indexes) {
    const name = `${table}_${index.columns.join("_")}_${index.unique ? "uniq" : "idx"}`;
    wanted.set(name, { columns: index.columns, unique: index.unique });
  }
  for (const field of Object.values(ir.fields)) {
    if (field.unique && !field.primaryKey) {
      const name = `${table}_${field.column}_uniq`;
      if (!wanted.has(name))
        wanted.set(name, { columns: [field.column], unique: true });
    } else if (field.indexed && !field.primaryKey) {
      const name = `${table}_${field.column}_idx`;
      if (!wanted.has(name))
        wanted.set(name, { columns: [field.column], unique: false });
    }
  }
  const liveIndexNames = new Set(
    live.indexes.filter((i) => i.table === table).map((i) => i.name)
  );
  const operations: DdlOp[] = [];
  for (const [name, index] of wanted) {
    if (!liveIndexNames.has(name))
      operations.push({
        kind: "addIndex",
        table,
        columns: index.columns,
        unique: index.unique,
        name,
      });
  }
  return operations;
}

/** Search drift: a model declaring `search` needs the vector + GIN index. */
function searchableDrift(
  table: string,
  ir: ModelDefinition,
  live: LiveSchema
): DdlOp[] {
  const search = ir.options.search;
  if (search === undefined) return [];
  const hasVector = live.columns.some(
    (c) => c.table === table && c.column === SEARCH_VECTOR_COLUMN
  );
  const hasIndex = live.indexes.some(
    (i) => i.table === table && i.name === searchIndexName(table)
  );
  if (hasVector && hasIndex) return [];
  return [
    {
      kind: "searchable",
      table,
      fields: search.fields,
      ...(search.language !== undefined ? { language: search.language } : {}),
    },
  ];
}

export async function migrateGenerate(
  models: Array<{ ir: BoundModel["ir"]; table: string; name: string }>,
  db?: AnyDb
): Promise<{ operations: DdlOp[]; source: string; extra: string[] }> {
  const database = dbOrAmbient(db);
  const live = await introspect(database);
  const operations: DdlOp[] = [];
  const extra: string[] = [];
  const liveTables = new Set(live.columns.map((c) => c.table));

  for (const model of models) {
    const table = model.table;
    if (!liveTables.has(table)) {
      operations.push({ kind: "createTable", table, model: model.name });
      operations.push(...searchableDrift(table, model.ir, live));
      continue;
    }
    const liveCols = new Map(
      live.columns.filter((c) => c.table === table).map((c) => [c.column, c])
    );
    for (const spec of columnsFromIR(model.ir)) {
      if (!liveCols.has(spec.name))
        operations.push({ kind: "addColumn", table, column: spec });
    }
    // Index + full-text drift (ADR-0020) for this model.
    operations.push(...indexDrift(table, model.ir, live));
    operations.push(...searchableDrift(table, model.ir, live));
    // Enum CHECK drift: compare live definition against expected values.
    for (const field of Object.values(model.ir.fields)) {
      if (field.kind !== "enum" || field.enumValues === undefined) continue;
      const expected = enumCheck(table, field.column, field.enumValues);
      const liveCheck = live.checks.find(
        (c) => c.table === table && c.name === expected.name
      );
      if (liveCheck === undefined) {
        operations.push({
          kind: "rewriteCheck",
          table,
          column: field.column,
          values: field.enumValues,
        });
      } else if (!checkMatches(liveCheck.definition, field.enumValues)) {
        operations.push({
          kind: "rewriteCheck",
          table,
          column: field.column,
          values: field.enumValues,
        });
      }
    }
  }

  // Extra live tables (not in any model) are reported, never dropped.
  const knownTables = new Set(models.map((m) => m.table));
  for (const table of liveTables) {
    if (!knownTables.has(table) && table !== MIGRATIONS_TABLE)
      extra.push(`table "${table}" has no model`);
  }

  return { operations, source: renderMigration(operations, models), extra };
}

/** Bound models for generation (registered models with tables). */
export function generatableModels(
  models: object[]
): Array<{ ir: BoundModel["ir"]; table: string; name: string }> {
  const out: Array<{ ir: BoundModel["ir"]; table: string; name: string }> = [];
  for (const model of models) {
    const bound = boundOf(model);
    if (bound?.table !== undefined && bound?.name !== undefined) {
      out.push({ ir: bound.ir, table: bound.table, name: bound.name });
    }
  }
  return out;
}
