// Root-builder + scope statics attached to a Model class.

import type { ModelHook } from "@kwiva/core";

import { QueryBuilder } from "../../query/builder";
import { mergeHooks, type HooksMap } from "../hooks";
import type { BoundModel } from "../types";

const QUERY_STATICS = [
  // root-builder entry points
  "where",
  "orWhere",
  "whereIn",
  "whereNotIn",
  "whereNull",
  "whereNotNull",
  "whereBetween",
  "whereLike",
  "search",
  "orderBy",
  "limit",
  "offset",
  "select",
  "distinct",
  "with",
  "withTrashed",
  "onlyTrashed",
  "tenant",
  "scope",
  "withoutGlobalScopes",
  "whereRecord",
  "has",
  "orHas",
  "whereHas",
  "orWhereHas",
  "whereDoesntHave",
  "orWhereDoesntHave",
  "withCount",
  "withAggregate",
  // terminals + mutations + aggregates
  "all",
  "get",
  "first",
  "firstOrFail",
  "find",
  "findOrFail",
  "findMany",
  "firstOrCreate",
  "firstOrNew",
  "updateOrCreate",
  "create",
  "insert",
  "destroy",
  "count",
  "exists",
  "chunk",
  "chunkById",
  "lazy",
  "cursor",
  "max",
  "sum",
  "avg",
  "pluck",
  "value",
] as const;

/* eslint-disable @typescript-eslint/no-explicit-any */
export function attachStatics(
  target: object,
  bound: BoundModel,
  scopes: Record<string, (query: any, ...args: any[]) => unknown>
): void {
  const statics = target as unknown as Record<
    string,
    (...args: unknown[]) => unknown
  >;

  for (const method of QUERY_STATICS) {
    statics[method] = (...args: unknown[]) =>
      dispatch(new QueryBuilder<any>(bound), method, args);
  }

  // Observer statics: `Post.observe({ created(ctx, row) {} })` merges handlers
  // into the model's hook map (registration order preserved).
  statics["observe"] = (handlers: unknown) => {
    for (const [name, handler] of Object.entries(handlers as HooksMap)) {
      for (const fn of Array.isArray(handler) ? handler : [handler]) {
        bound.hooks = mergeHooks(bound.hooks, name as ModelHook, fn);
        if (!bound.ir.hooks.some((h) => h.name === name))
          bound.ir.hooks.push({ name: name as ModelHook });
      }
    }
    return target;
  };

  // Scope statics: `Post.active()` → rooted builder with the scope applied
  // and sibling scopes attached (scope-first chaining to any depth).
  for (const [name, fn] of Object.entries(scopes)) {
    statics[name] = (...args: unknown[]) => {
      const qb = new QueryBuilder<any>(bound).withScopes(scopes);
      const out = fn(qb, ...args);
      return out ?? qb;
    };
  }
}

function dispatch(
  qb: QueryBuilder<any>,
  method: string,
  args: unknown[]
): unknown {
  return (qb as unknown as Record<string, (...a: unknown[]) => unknown>)[
    method
  ]?.(...args);
}
