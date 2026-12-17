// Relations — shared helpers for the batched loader.
//
// Paths (comments.author) expand level by level: one follow-up query per
// relation per depth — never N+1.

import pluralize from "pluralize";

import type { RelationDefinition } from "@kwivajs/core";

import { primaryKeyField } from "../model/concerns/partition";
import { boundOf, type BoundModel } from "../model/define-model";
import { registeredModels, resolveModel } from "../model/register";
import { fkColumn, pivotTable } from "../query/naming";

export interface LoadedRelation {
  /** Static target; omitted for `morphTo` (see `targets`). */
  target?: BoundModel;
  /** parent index → loaded data | data[] | null. */
  rows: Map<number, unknown>;
  /** Per-parent target override (morphTo loads heterogeneous models). */
  targets?: Map<number, BoundModel>;
}

/** The target for one parent (morph-aware). */
export function targetFor(
  loaded: LoadedRelation,
  index: number
): BoundModel | undefined {
  return loaded.targets?.get(index) ?? loaded.target;
}

/** Distinct non-null values (relation id collection). */
export function distinct<T>(values: Array<T | null | undefined>): T[] {
  return [
    ...new Set(values.filter((v) => v !== null && v !== undefined) as T[]),
  ];
}

export function targetBinding(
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

export function pkFieldOf(bound: BoundModel): string {
  return primaryKeyField(bound.ir);
}

export function tableOf(bound: BoundModel): string {
  if (bound.table === undefined) throw new Error("model is not registered");
  return bound.table;
}

/** Pivot table + FK columns for a pivot relation (reads and writes agree). */
export interface PivotColumns {
  table: string;
  /** FK column pointing at the parent model. */
  parentCol: string;
  /** FK column pointing at the target model. */
  targetCol: string;
}

export function pivotOf(
  bound: BoundModel,
  target: BoundModel,
  rel: RelationDefinition,
  relName?: string
): PivotColumns {
  if (rel.type === "morphToMany") {
    const morphName = rel.morphName ?? relName ?? "";
    return {
      table: rel.through ?? pluralize(morphName),
      parentCol: fkColumn(morphName),
      targetCol: fkColumn(pluralize.singular(tableOf(target))),
    };
  }
  return {
    table: rel.through ?? pivotTable(tableOf(bound), tableOf(target)),
    parentCol: `${pluralize.singular(tableOf(bound))}_id`,
    targetCol: `${pluralize.singular(tableOf(target))}_id`,
  };
}

/**
 * Resolve a dotted relation path (`comments.author`) to its final target.
 * `morphTo` segments are rejected: the owner type varies per row, so one
 * constrained query cannot target it.
 */
export function pathTarget(bound: BoundModel, path: string): BoundModel {
  let current = bound;
  for (const segment of path.split(".")) {
    const rel = current.ir.relations[segment];
    if (rel === undefined) {
      const known = Object.keys(current.ir.relations).join(", ") || "(none)";
      throw new Error(
        `unknown relation "${segment}" in "${path}" — known relations: ${known}`
      );
    }
    if (rel.type === "morphTo") {
      throw new Error(
        `"${path}" crosses morphTo relation "${segment}" — per-row owner types cannot be constrained by one query; filter each concrete owner type instead`
      );
    }
    current = targetBinding(current, segment).target;
  }
  return current;
}

/**
 * FK column on the target for a hasMany/hasOne: scan the target's belongsTo
 * relations for the back-reference to the parent model; fall back to the
 * Eloquent convention (`{parent_singular}_id`).
 */
export function inverseFkColumn(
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
