// Join planner — breadth-first `.with()` expansion (kysely-pglite-bunsql.md D6).
//
// Paths (`comments.author`) expand level by level: one follow-up query per
// relation per depth — never N+1. `loadRelationData` (loader.ts) executes a
// single level; this module walks the tree.

import type { BoundModel } from "../model/define-model";
import { attachLoaded, loadRelationData } from "./loader";

/** Instance wrapper (injected by the query builder to avoid a cycle). */
export type WrapInstance = (
  target: BoundModel,
  data: Record<string, unknown>
) => unknown;

/**
 * Eager-load `paths` onto `instances` breadth-first. Direct relations load
 * first; nested segments recurse into the loaded children.
 */
export async function loadWith(
  bound: BoundModel,
  instances: Array<Record<string, unknown>>,
  paths: string[],
  tenantId: string | undefined,
  wrap: WrapInstance
): Promise<void> {
  if (instances.length === 0 || paths.length === 0) return;
  const byRel = new Map<string, string[]>();
  for (const path of paths) {
    const [head, ...rest] = path.split(".");
    if (head === undefined || head === "") continue;
    const list = byRel.get(head) ?? [];
    if (rest.length > 0) list.push(rest.join("."));
    byRel.set(head, list);
  }
  for (const [relName, nested] of byRel) {
    const plain = instances.map((instance) => ({ ...instance }));
    const loaded = await loadRelationData(bound, relName, plain, tenantId);
    attachLoaded(instances, relName, loaded, wrap);
    if (nested.length > 0) {
      const children: Array<Record<string, unknown>> = [];
      for (const instance of instances) {
        const value = (instance as Record<string, unknown>)[relName];
        const list = Array.isArray(value)
          ? value
          : value !== null && value !== undefined
            ? [value]
            : [];
        for (const child of list)
          children.push(child as Record<string, unknown>);
      }
      if (children.length > 0 && loaded.target !== undefined)
        await loadWith(loaded.target, children, nested, tenantId, wrap);
    }
  }
}
