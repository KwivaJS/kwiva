// IR drift — diff registered models against the live schema.
//
// Returns operations + a `defineMigration` file source (file writing is the
// CLI's job at M8). Extra live objects are reported, never dropped. Model
// tables are created before any index/FK/pivot that references them.

import type { ModelDefinition } from "@kwivajs/core";

import { boundOf } from "../model/register";
import type { LiveSchema } from "./introspect";
import { introspect } from "./introspect";
import { modelDrift, pivotDrift, pivotTables } from "./drift-relations";
import { renderMigration } from "./render";
import type { DdlOp } from "./render";
import { dbOrAmbient, MIGRATIONS_TABLE } from "./runner";
import type { AnyDb } from "./runner";

export interface GeneratedModel {
  ir: ModelDefinition;
  table: string;
  name: string;
}

export interface GenerateOptions {
  /** Explicit migration name; defaults to a unique timestamp name. */
  name?: string;
  /** Existing migration names to avoid when generating one. */
  taken?: Iterable<string>;
}

/** Ordered operations for the whole model set. */
function planOperations(models: GeneratedModel[], live: LiveSchema): DdlOp[] {
  const liveTables = new Set(live.columns.map((column) => column.table));
  const operations: DdlOp[] = [];
  for (const model of models) {
    if (liveTables.has(model.table)) continue;
    operations.push({
      kind: "createTable",
      table: model.table,
      model: model.name,
    });
  }
  for (const model of models) {
    operations.push(...modelDrift(model, live, liveTables.has(model.table)));
  }
  operations.push(...pivotDrift(models, live));
  return operations;
}

/** Live tables no model or pivot owns (reported, never dropped). */
function unmanagedTables(models: GeneratedModel[], live: LiveSchema): string[] {
  const known = new Set([
    ...models.map((model) => model.table),
    ...pivotTables(models),
    MIGRATIONS_TABLE,
  ]);
  const tables = new Set(live.columns.map((column) => column.table));
  return [...tables]
    .filter((table) => !known.has(table))
    .map((table) => `table "${table}" has no model`);
}

export async function migrateGenerate(
  models: GeneratedModel[],
  db?: AnyDb,
  options: GenerateOptions = {}
): Promise<{ operations: DdlOp[]; source: string; extra: string[] }> {
  const database = dbOrAmbient(db);
  const live = await introspect(database);
  const operations = planOperations(models, live);
  return {
    operations,
    source: renderMigration(operations, models, options),
    extra: unmanagedTables(models, live),
  };
}

/** Bound models for generation (registered models with tables). */
export function generatableModels(models: object[]): GeneratedModel[] {
  const out: GeneratedModel[] = [];
  for (const model of models) {
    const bound = boundOf(model);
    if (bound?.table !== undefined && bound?.name !== undefined) {
      out.push({ ir: bound.ir, table: bound.table, name: bound.name });
    }
  }
  return out;
}
