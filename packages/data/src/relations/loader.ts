// Relations loader — batched follow-ups, never N+1 (kysely-pglite-bunsql.md D6).
//
// `.with()` eager loads breadth-first (one follow-up query per relation);
// instance `.load()` reuses the same path for a single parent. belongsTo
// resolves through one `whereIn` on the target PK; hasMany/hasOne through one
// `whereIn` on the FK; manyToMany through the pivot table + one target query.

import pluralize from "pluralize";

import type { RelationDefinition } from "@kwiva/core";

import { getDb } from "../dialect/db";
import { boundOf, type BoundModel } from "../model/define-model";
import { registeredModels, resolveModel } from "../model/register";
import { emptyState, resolveBinding, runSelect } from "../query/compiler";
import { fkColumn, pivotTable } from "../query/naming";

export interface LoadedRelation {
  target: BoundModel;
  /** parent index → loaded data | data[] | null. */
  rows: Map<number, unknown>;
}

function targetBinding(
  bound: BoundModel,
  relName: string
): { rel: RelationDefinition; target: BoundModel } {
  const rel = bound.ir.relations[relName];
  if (rel === undefined) {
    const known = Object.keys(bound.ir.relations).join(", ") || "(none)";
    throw new Error(
      `unknown relation "${relName}" — known relations: ${known}`
    );
  }
  const model = resolveModel(rel.target);
  const target = boundOf(model);
  if (target === undefined || target.table === undefined) {
    throw new Error(
      `relation "${relName}" target "${rel.target}" is not registered`
    );
  }
  return { rel, target };
}

/**
 * Load one relation for `parents` (plain hydrated data). Returns the target
 * bound (for instance wrapping) + per-parent results.
 */
export async function loadRelationData(
  bound: BoundModel,
  relName: string,
  parents: Array<Record<string, unknown>>,
  tenantId?: string
): Promise<LoadedRelation> {
  const { rel, target } = targetBinding(bound, relName);
  const binding = resolveBinding(target);
  const rows = new Map<number, unknown>();
  if (parents.length === 0) return { target, rows };

  if (rel.type === "belongsTo") {
    const fkKey = `${relName}Id`;
    const ids = [
      ...new Set(
        parents
          .map((p) => p[fkKey])
          .filter((v) => v !== null && v !== undefined)
      ),
    ];
    const byId = new Map<unknown, Record<string, unknown>>();
    if (ids.length > 0) {
      const state = emptyState();
      state.wheres = [
        {
          kind: "in",
          field: pkFieldOf(target),
          values: ids,
          negate: false,
          raw: false,
        },
      ];
      if (tenantId !== undefined) state.tenantId = tenantId;
      for (const row of await runSelect(getDb(), binding, state)) {
        byId.set(row[pkFieldOf(target)], row);
      }
    }
    parents.forEach((parent, index) => {
      rows.set(
        index,
        parent[fkKey] == null ? null : (byId.get(parent[fkKey]) ?? null)
      );
    });
    return { target, rows };
  }

  if (rel.type === "hasMany" || rel.type === "hasOne") {
    const fkCol = inverseFkColumn(bound, target, relName);
    const parentPk = bound.ir.options.primaryKey ?? "id";
    const pks = [
      ...new Set(
        parents
          .map((p) => p[parentPk])
          .filter((v) => v !== null && v !== undefined)
      ),
    ];
    const grouped = new Map<unknown, Array<Record<string, unknown>>>();
    // Group by FIELD key: rows are hydrated (field-keyed), the FK is a column.
    const groupKey = binding.fields.get(fkCol) ?? fkCol;
    if (pks.length > 0) {
      const state = emptyState();
      state.wheres = [
        { kind: "in", field: fkCol, values: pks, negate: false, raw: true },
      ];
      if (tenantId !== undefined) state.tenantId = tenantId;
      for (const row of await runSelect(getDb(), binding, state)) {
        const key = row[groupKey];
        const list = grouped.get(key);
        if (list !== undefined) list.push(row);
        else grouped.set(key, [row]);
      }
    }
    parents.forEach((parent, index) => {
      const list = grouped.get(parent[parentPk]) ?? [];
      rows.set(index, rel.type === "hasOne" ? (list[0] ?? null) : list);
    });
    return { target, rows };
  }

  // manyToMany via the pivot table.
  const pivot = rel.through ?? pivotTable(tableOf(bound), tableOf(target));
  const parentPk = bound.ir.options.primaryKey ?? "id";
  const targetPk = target.ir.options.primaryKey ?? "id";
  const parentCol = `${pluralize.singular(tableOf(bound))}_id`;
  const targetCol = `${pluralize.singular(tableOf(target))}_id`;
  const pks = [
    ...new Set(
      parents
        .map((p) => p[parentPk])
        .filter((v) => v !== null && v !== undefined)
    ),
  ];
  if (pks.length > 0) {
    const pivotRows = (await getDb()
      .selectFrom(pivot)
      .selectAll()
      .where(parentCol, "in", pks)
      .execute()) as Array<Record<string, unknown>>;
    const targetIds = [...new Set(pivotRows.map((r) => r[targetCol]))];
    const byId = new Map<unknown, Record<string, unknown>>();
    if (targetIds.length > 0) {
      const state = emptyState();
      state.wheres = [
        {
          kind: "in",
          field: targetPk,
          values: targetIds,
          negate: false,
          raw: false,
        },
      ];
      if (tenantId !== undefined) state.tenantId = tenantId;
      for (const row of await runSelect(getDb(), binding, state))
        byId.set(row[targetPk], row);
    }
    const byParent = new Map<unknown, Array<Record<string, unknown>>>();
    for (const prow of pivotRows) {
      const target = byId.get(prow[targetCol]);
      if (target === undefined) continue;
      const list = byParent.get(prow[parentCol]);
      if (list !== undefined) list.push(target);
      else byParent.set(prow[parentCol], [target]);
    }
    parents.forEach((parent, index) => {
      rows.set(index, byParent.get(parent[parentPk]) ?? []);
    });
    return { target, rows };
  }
  parents.forEach((_, index) => rows.set(index, []));
  return { target, rows };
}

function pkFieldOf(bound: BoundModel): string {
  const pk = Object.values(bound.ir.fields).find((f) => f.primaryKey);
  return pk?.name ?? bound.ir.options.primaryKey ?? "id";
}

function tableOf(bound: BoundModel): string {
  if (bound.table === undefined) throw new Error("model is not registered");
  return bound.table;
}

/**
 * FK column on the target for a hasMany/hasOne: scan the target's belongsTo
 * relations for the back-reference to the parent model; fall back to the
 * Eloquent convention (`{parent_singular}_id`).
 */
function inverseFkColumn(
  parent: BoundModel,
  target: BoundModel,
  relName: string
): string {
  const parentName = parent.name ?? "";
  for (const candidate of Object.values(target.ir.relations)) {
    if (candidate.type !== "belongsTo") continue;
    try {
      const candidateTarget = resolveModel(candidate.target);
      if (candidateTarget === parentModelOf(parent))
        return fkColumn(candidate.name);
    } catch {
      continue;
    }
  }
  void parentName;
  void relName;
  return `${pluralize.singular(tableOf(parent))}_id`;
}

function parentModelOf(parent: BoundModel): unknown {
  // The registered Model class for the parent (reverse lookup by table).
  for (const model of registeredModels()) {
    const bound = boundOf(model);
    if (bound === parent) return model;
  }
  return undefined;
}

/** Attach eager-loaded relations to instances (wraps into target instances). */
export function attachLoaded(
  instances: Array<Record<string, unknown>>,
  relName: string,
  loaded: LoadedRelation,
  wrap: (target: BoundModel, data: Record<string, unknown>) => unknown
): void {
  instances.forEach((instance, index) => {
    const value = loaded.rows.get(index);
    const wrapped = Array.isArray(value)
      ? value.map((row) => wrap(loaded.target, row as Record<string, unknown>))
      : value !== null && value !== undefined
        ? wrap(loaded.target, value as Record<string, unknown>)
        : value;
    Object.defineProperty(instance, relName, {
      value: wrapped,
      enumerable: true,
      configurable: true,
      writable: true,
    });
  });
}
