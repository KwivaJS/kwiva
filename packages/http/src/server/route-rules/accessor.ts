// Per-request route-rule accessor.
//
// The pipeline resolves the merged rules once per request and attaches them to
// the Kwiva ctx here; middleware, hooks and handlers read them back with
// `routeRulesFor(ctx)`. A WeakMap keeps the ctx shape untouched (no field is
// added to `HttpContext`), so contexts are collectable as usual.

import type { RouteRule } from "./types";

const rulesByContext = new WeakMap<object, RouteRule>();

/** Merged route rules for a request context ({} when none applied). */
export function routeRulesFor(ctx: object): RouteRule {
  return rulesByContext.get(ctx) ?? {};
}

/** Attach resolved rules to a request context (pipeline only). */
export function attachRouteRules(ctx: object, rules: RouteRule): void {
  if (Object.keys(rules).length === 0) rulesByContext.delete(ctx);
  else rulesByContext.set(ctx, rules);
}
