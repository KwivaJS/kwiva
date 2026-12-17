// Global scopes — model-level predicates applied to every root query.
//
// Scopes run against a throwaway builder seeded with the query's current
// state, so every terminal (reads, writes, aggregates, eager loads through
// `runSelect`) honours them without touching each call site. `withoutGlobalScopes()`
// sets `globalsDisabled`; the applied marker keeps `chunk`/`lazy` clones from
// stacking the predicates twice.

import { QueryBuilder } from "./builder";
import type { QueryState, ResolvedBinding } from "./compiler";
import { cloneState, setState, stateOf } from "./state";

/* eslint-disable @typescript-eslint/no-explicit-any */
export function scopedState(
  binding: ResolvedBinding,
  state: QueryState
): QueryState {
  const bound = binding.bound;
  if (bound === undefined || bound.globalScopes.length === 0) return state;
  if (state.globalsApplied === true || state.globalsDisabled === true)
    return state;
  const scoped = new QueryBuilder<any>(bound).asMutable();
  setState(scoped, cloneState(state));
  // Scopes may be expression-bodied and return a NEW builder (immutable
  // chaining); follow the returned value instead of reading the original.
  let builder = scoped;
  for (const scope of bound.globalScopes) {
    const next = scope(builder);
    if (next !== undefined && next !== null)
      builder = (next as QueryBuilder<any>).asMutable();
  }
  const next = stateOf(builder);
  next.globalsApplied = true;
  return next;
}
