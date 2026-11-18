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
  const scoped = new QueryBuilder<any>(bound);
  setState(scoped, cloneState(state));
  for (const scope of bound.globalScopes) scope(scoped);
  const next = stateOf(scoped);
  next.globalsApplied = true;
  return next;
}
