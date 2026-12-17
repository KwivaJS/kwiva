// Join planner — breadth-first `.with()` expansion (kysely-pglite-bunsql.md D6).
//
// Paths (`comments.author`) expand level by level: one follow-up query per
// relation per depth — never N+1. `loadRelationData` (loader.ts) executes a
// single level; this module walks the tree. `morphTo` targets are grouped by
// their per-parent concrete model, so nested paths load under every type.

import type { BoundModel } from "../model/define-model";
import type { WithSpec } from "../query/compiler";
import { mergeFilters } from "./constraints";
import { attachLoaded, loadRelationData } from "./loader";
import type { LoadedRelation } from "./shared";
import { targetFor } from "./shared";
import type { SubFilter } from "./plans";

/** Instance wrapper (injected by the query builder to avoid a cycle). */
export type WrapInstance = (
  target: BoundModel,
  data: Record<string, unknown>
) => unknown;

interface SpecGroup {
  nested: WithSpec[];
  filters: SubFilter[];
}

/**
 * Eager-load `specs` onto `instances` breadth-first. Direct relations load
 * first; nested segments recurse into the loaded children.
 */
export async function loadWith(
  bound: BoundModel,
  instances: Array<Record<string, unknown>>,
  specs: WithSpec[],
  tenantId: string | undefined,
  wrap: WrapInstance
): Promise<void> {
  if (instances.length === 0 || specs.length === 0) return;
  // Independent relations load in parallel; each branch owns its own attach
  // and nested walk. Loaders read only key/FK fields, so sharing the parent
  // records is safe (and avoids copying every instance per relation).
  await Promise.all(
    [...groupSpecs(specs)].map(async ([relName, group]) => {
      const loaded = await loadRelationData(
        bound,
        relName,
        instances,
        tenantId,
        mergeFilters(group.filters)
      );
      attachLoaded(instances, relName, loaded, wrap);
      if (group.nested.length === 0) return;
      for (const [target, rows] of childrenByTarget(
        instances,
        relName,
        loaded
      )) {
        await loadWith(target, rows, group.nested, tenantId, wrap);
      }
    })
  );
}

/** Group specs by head relation: filters apply here, the rest recurses. */
function groupSpecs(specs: WithSpec[]): Map<string, SpecGroup> {
  const byRel = new Map<string, SpecGroup>();
  for (const spec of specs) {
    const [head, ...rest] = spec.path.split(".");
    if (head === undefined || head === "") continue;
    const group = byRel.get(head) ?? { nested: [], filters: [] };
    if (rest.length > 0) {
      group.nested.push({
        path: rest.join("."),
        ...(spec.filter !== undefined ? { filter: spec.filter } : {}),
      });
    } else if (spec.filter !== undefined) {
      group.filters.push(spec.filter);
    }
    byRel.set(head, group);
  }
  return byRel;
}

/**
 * Attached children grouped by their concrete target model. For static
 * relations that is one group; `morphTo` yields one per owner type. Reads the
 * wrapped instances (not the raw rows) so nested loads land on what the
 * parent exposes.
 */
function childrenByTarget(
  instances: Array<Record<string, unknown>>,
  relName: string,
  loaded: LoadedRelation
): Map<BoundModel, Array<Record<string, unknown>>> {
  const groups = new Map<BoundModel, Array<Record<string, unknown>>>();
  instances.forEach((instance, index) => {
    const target = targetFor(loaded, index);
    if (target === undefined) return;
    const value = instance[relName];
    const rows = Array.isArray(value)
      ? value
      : value === null || value === undefined
        ? []
        : [value];
    if (rows.length === 0) return;
    const list = groups.get(target) ?? [];
    for (const row of rows) list.push(row as Record<string, unknown>);
    groups.set(target, list);
  });
  return groups;
}
