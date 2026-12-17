// Polymorphic loaders — morphTo / morphMany / morphToMany.
//
// The owning model is recorded in a `{morphName}_type` column (the model's
// registered const name, e.g. `"Post"`) alongside the key in `{morphName}_id`.

import type { RelationDefinition } from "@kwivajs/core";

import type { BoundModel } from "../model/define-model";
import { boundOf } from "../model/define-model";
import { resolveModel } from "../model/register";
import {
  emptyState,
  resolveBinding,
  runSelect,
  type ResolvedBinding,
} from "../query/compiler";
import { columnName, fkColumn } from "../query/naming";
import { getDb } from "../runtime";
import { applyLoadFilter } from "./constraints";
import type { SubFilter } from "./plans";
import { distinct, pivotOf, pkFieldOf, tableOf } from "./shared";

export interface MorphToResult {
  rows: Map<number, unknown>;
  /** Per-parent resolved model (heterogeneous targets). */
  targets: Map<number, BoundModel>;
}

/** morphTo — resolve each parent's type column to a model, batch per type. */
export async function loadMorphTo(
  relName: string,
  parents: Array<Record<string, unknown>>,
  tenantId?: string
): Promise<MorphToResult> {
  const rows = new Map<number, unknown>();
  const targets = new Map<number, BoundModel>();
  const byType = groupByType(relName, parents);
  for (const [type, entries] of byType) {
    const target = requireBound(type);
    const binding = resolveBinding(target);
    const pk = pkFieldOf(target);
    const state = emptyState();
    state.wheres = [
      {
        kind: "in",
        field: binding.pkColumn,
        values: distinct(entries.map((entry) => entry.id)),
        negate: false,
        raw: true,
      },
    ];
    if (tenantId !== undefined) state.tenantId = tenantId;
    const byId = new Map<unknown, Record<string, unknown>>();
    for (const row of await runSelect(getDb(), binding, state)) {
      byId.set(row[pk], row);
    }
    for (const entry of entries) {
      targets.set(entry.index, target);
      rows.set(entry.index, byId.get(entry.id) ?? null);
    }
  }
  return { rows, targets };
}

/** morphMany — targets carry `{morphName}_type` + `{morphName}_id`. */
export async function loadMorphMany(
  bound: BoundModel,
  binding: ResolvedBinding,
  rel: RelationDefinition,
  relName: string,
  parents: Array<Record<string, unknown>>,
  tenantId?: string,
  filter?: SubFilter
): Promise<Map<number, unknown>> {
  const morphName = rel.morphName ?? relName;
  const typeCol = `${columnName(morphName)}_type`;
  const idCol = fkColumn(morphName);
  const idKey = binding.fields.get(idCol) ?? `${morphName}Id`;
  const parentPk = pkFieldOf(bound);
  const pks = distinct(parents.map((parent) => parent[parentPk]));
  const grouping = new Map<unknown, Array<Record<string, unknown>>>();
  if (pks.length > 0) {
    const state = emptyState();
    state.wheres = [
      {
        kind: "basic",
        field: typeCol,
        op: "=",
        value: bound.name ?? tableOf(bound),
        raw: true,
      },
      { kind: "in", field: idCol, values: pks, negate: false, raw: true },
    ];
    if (tenantId !== undefined) state.tenantId = tenantId;
    applyLoadFilter(state, filter);
    for (const row of await runSelect(getDb(), binding, state)) {
      const key = row[idKey];
      const list = grouping.get(key);
      if (list !== undefined) list.push(row);
      else grouping.set(key, [row]);
    }
  }
  return groupByParent(parents, parentPk, grouping);
}

/** morphToMany — pivot carries `{morphName}_type` + `{morphName}_id`. */
export async function loadMorphToMany(
  bound: BoundModel,
  target: BoundModel,
  binding: ResolvedBinding,
  rel: RelationDefinition,
  relName: string,
  parents: Array<Record<string, unknown>>,
  tenantId?: string,
  filter?: SubFilter
): Promise<Map<number, unknown>> {
  const morphName = rel.morphName ?? relName;
  const pivot = pivotOf(bound, target, rel, relName);
  const parentPk = pkFieldOf(bound);
  const parentType = bound.name ?? tableOf(bound);
  const pks = distinct(parents.map((parent) => parent[parentPk]));
  const grouping = new Map<unknown, Array<Record<string, unknown>>>();
  if (pks.length > 0) {
    const pivotRows = (await getDb()
      .selectFrom(pivot.table)
      .selectAll()
      .where(`${columnName(morphName)}_type`, "=", parentType)
      .where(pivot.parentCol, "in", pks)
      .execute()) as Array<Record<string, unknown>>;
    const targetPk = pkFieldOf(target);
    const byId = new Map<unknown, Record<string, unknown>>();
    const targetIds = distinct(pivotRows.map((row) => row[pivot.targetCol]));
    if (targetIds.length > 0) {
      const state = emptyState();
      state.wheres = [
        {
          kind: "in",
          field: binding.pkColumn,
          values: targetIds,
          negate: false,
          raw: true,
        },
      ];
      if (tenantId !== undefined) state.tenantId = tenantId;
      applyLoadFilter(state, filter);
      for (const row of await runSelect(getDb(), binding, state)) {
        byId.set(row[targetPk], row);
      }
    }
    for (const pivotRow of pivotRows) {
      const row = byId.get(pivotRow[pivot.targetCol]);
      if (row === undefined) continue;
      // Same contract as manyToMany: attach the full pivot row under `pivot`,
      // and copy the target per link so parents with different pivot values
      // never share (or mutate) one target object.
      const linked = { ...row, pivot: { ...pivotRow } };
      const key = pivotRow[pivot.parentCol];
      const list = grouping.get(key);
      if (list !== undefined) list.push(linked);
      else grouping.set(key, [linked]);
    }
  }
  return groupByParent(parents, parentPk, grouping);
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function groupByType(
  relName: string,
  parents: Array<Record<string, unknown>>
): Map<string, Array<{ index: number; id: unknown }>> {
  const typeKey = `${relName}Type`;
  const idKey = `${relName}Id`;
  const byType = new Map<string, Array<{ index: number; id: unknown }>>();
  parents.forEach((parent, index) => {
    const type = parent[typeKey];
    const id = parent[idKey];
    if (typeof type !== "string" || type === "" || id == null) return;
    const list = byType.get(type) ?? [];
    list.push({ index, id });
    byType.set(type, list);
  });
  return byType;
}

function groupByParent(
  parents: Array<Record<string, unknown>>,
  parentPk: string,
  grouping: Map<unknown, Array<Record<string, unknown>>>
): Map<number, unknown> {
  const rows = new Map<number, unknown>();
  parents.forEach((parent, index) => {
    rows.set(index, grouping.get(parent[parentPk]) ?? []);
  });
  return rows;
}

function requireBound(name: string): BoundModel {
  const bound = boundOf(resolveModel(name));
  if (bound === undefined || bound.table === undefined) {
    throw new Error(`morphTo type "${name}" is not a registered model`);
  }
  return bound;
}
