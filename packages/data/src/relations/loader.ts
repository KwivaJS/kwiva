// Relations loader — batched follow-ups, never N+1 (kysely-pglite-bunsql.md D6).
//
// `.with()` eager loads breadth-first (one follow-up query per relation);
// instance `.load()` reuses the same path for a single parent. belongsTo
// resolves through one `whereIn` on the target PK; hasMany/hasOne through one
// `whereIn` on the FK; manyToMany through the pivot table + one target query.

import { tenantFieldOf } from "../model/concerns/partition";
import type { BoundModel } from "../model/define-model";
import { resolveBinding } from "../query/compiler";
import { loadBelongsTo } from "./belongs-to";
import { loadHasMany } from "./has-many";
import { loadManyToMany } from "./many-to-many";
import { loadMorphMany, loadMorphTo, loadMorphToMany } from "./polymorphic";
import { loadThrough } from "./through";
import { targetBinding } from "./shared";
import type { LoadedRelation } from "./shared";

export type { LoadedRelation } from "./shared";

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
  // Lazy loads have no query state to carry the tenant: inherit it from the
  // parent row so a `.load()` cannot silently cross tenants.
  tenantId ??= parentTenant(bound, parents);
  const morph = await loadMorphToRelation(bound, relName, parents, tenantId);
  if (morph !== undefined) return morph;
  const { rel, target } = targetBinding(bound, relName);
  const binding = resolveBinding(target);
  if (parents.length === 0) return { target, rows: new Map<number, unknown>() };

  if (rel.type === "belongsTo") {
    const rows = await loadBelongsTo(
      target,
      binding,
      relName,
      parents,
      tenantId
    );
    return { target, rows };
  }

  if (rel.type === "hasMany" || rel.type === "hasOne") {
    const rows = await loadHasMany(
      bound,
      target,
      binding,
      relName,
      rel.type,
      parents,
      tenantId
    );
    return { target, rows };
  }

  if (rel.type === "hasOneThrough" || rel.type === "hasManyThrough") {
    const rows = await loadThrough(bound, binding, rel, parents, tenantId);
    return { target, rows };
  }

  if (rel.type === "morphMany") {
    const rows = await loadMorphMany(
      bound,
      binding,
      rel,
      relName,
      parents,
      tenantId
    );
    return { target, rows };
  }

  if (rel.type === "morphToMany") {
    const rows = await loadMorphToMany(
      bound,
      target,
      binding,
      rel,
      relName,
      parents,
      tenantId
    );
    return { target, rows };
  }

  const rows = await loadManyToMany(
    bound,
    target,
    binding,
    rel,
    parents,
    tenantId
  );
  return { target, rows };
}

/** Dispatch a polymorphic owner relation, or undefined for other kinds. */
async function loadMorphToRelation(
  bound: BoundModel,
  relName: string,
  parents: Array<Record<string, unknown>>,
  tenantId: string | undefined
): Promise<LoadedRelation | undefined> {
  const direct = bound.ir.relations[relName];
  if (direct?.type !== "morphTo") return undefined;
  if (parents.length === 0) return { rows: new Map<number, unknown>() };
  return loadMorphTo(relName, parents, tenantId);
}

/** Tenant id carried by the first parent row (field or column spelling). */
function parentTenant(
  bound: BoundModel,
  parents: Array<Record<string, unknown>>
): string | undefined {
  const field = tenantFieldOf(bound.ir);
  if (field === undefined) return undefined;
  const column = bound.ir.fields[field]?.column ?? field;
  for (const parent of parents) {
    const value = parent[field] ?? parent[column];
    if (typeof value === "string") return value;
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
    const target = loaded.targets?.get(index) ?? loaded.target;
    const wrapRow = (row: Record<string, unknown>): unknown =>
      target !== undefined ? wrap(target, row) : row;
    const wrapped = Array.isArray(value)
      ? value.map((row) => wrapRow(row as Record<string, unknown>))
      : value !== null && value !== undefined
        ? wrapRow(value as Record<string, unknown>)
        : value;
    Object.defineProperty(instance, relName, {
      value: wrapped,
      enumerable: true,
      configurable: true,
      writable: true,
    });
  });
}
