// Relation constraints — capture from a sub-builder and apply to a load.
//
// `.with("comments", (q) => q.where(...))` and `whereHas("comments", ...)`
// share one filter shape (`WithFilter`): raw column predicates plus the
// withTrashed/tenant flags. Capture rewrites field keys to columns; applying
// merges the flags into the loader's query state.

import type { BoundModel } from "../model/define-model";
import type { QueryState, WithFilter } from "../query/compiler";
import { resolveBinding } from "../query/compiler";
import { rawNodes, type SubFilter } from "./plans";

/** Snapshot a constrained sub-builder's state against its target model. */
export function captureSubFilter(
  target: BoundModel,
  state: QueryState
): SubFilter {
  assertSupported(state);
  return {
    nodes: rawNodes(state.wheres, resolveBinding(target).columns),
    ...(state.withTrashedFlag === true ? { withTrashed: true } : {}),
    ...(state.tenantId !== undefined ? { tenantId: state.tenantId } : {}),
  };
}

/**
 * Constraints may only shape which rows load. Anything else (`orderBy`,
 * `limit`, `select`, …) would be silently dropped by the batched loader, so
 * reject it here instead.
 */
function assertSupported(state: QueryState): void {
  const unsupported: string[] = [];
  if (state.selects !== undefined) unsupported.push("select");
  if (state.orderBys.length > 0) unsupported.push("orderBy");
  if (state.limitValue !== undefined) unsupported.push("limit");
  if (state.offsetValue !== undefined) unsupported.push("offset");
  if ((state.joins ?? []).length > 0) unsupported.push("join");
  if (state.withs.length > 0) unsupported.push("with");
  if (state.search !== undefined) unsupported.push("search");
  if (state.onlyTrashedFlag === true) unsupported.push("onlyTrashed");
  if (state.distinctFlag === true) unsupported.push("distinct");
  if (state.withCounts !== undefined) unsupported.push("withCount");
  if (state.globalsDisabled === true) unsupported.push("withoutGlobalScopes");
  if (unsupported.length === 0) return;
  throw new Error(
    `relation constraints support where/withTrashed/tenant only (got ${unsupported.join(", ")})`
  );
}

/** Merge a captured filter into a loader's query state (scopes included). */
export function applyLoadFilter(state: QueryState, filter?: SubFilter): void {
  if (filter === undefined) return;
  if (filter.withTrashed === true) state.withTrashedFlag = true;
  if (filter.tenantId !== undefined) state.tenantId = filter.tenantId;
  state.wheres.push(...filter.nodes);
}

/** Combine the filters collected for one relation path (AND semantics). */
export function mergeFilters(filters: SubFilter[]): SubFilter | undefined {
  if (filters.length === 0) return undefined;
  const merged: WithFilter = { nodes: filters.flatMap((f) => f.nodes) };
  if (filters.some((f) => f.withTrashed === true)) merged.withTrashed = true;
  for (const filter of filters) {
    if (filter.tenantId !== undefined) merged.tenantId = filter.tenantId;
  }
  return merged;
}
