// Applying resolved rules in the pipeline, in the documented order:
// cors → headers → redirect → proxy. The cache phase wraps the handler pass
// (`cachedHandler` in server/http-cache), so it runs after these short-circuits
// and immediately before the route handler.

import type { HttpContext } from "../../pipeline/context";
import type { CacheRule } from "../http-cache";
import { normalizeRouteRule } from "./compile";
import { applyCorsRule } from "./cors";
import { proxyRequest } from "./proxy";
import type { RouteRule } from "./types";

/** Redirect rule → response (302 unless the rule names a status). */
export function redirectResponse(
  ctx: HttpContext,
  rule: RouteRule["redirect"]
): Response | undefined {
  if (rule === undefined) return undefined;
  if (typeof rule === "string") return ctx.redirect(rule);
  return ctx.redirect(rule.to, rule.status ?? 302);
}

/**
 * Fold the standalone `swr` shorthand into the cache rule.
 * `cache: false` disables caching; `swr: n` enables SWR for n seconds.
 * Shorthands (`cache: n`, `isr`, `static`) are normalized first; that is
 * idempotent, so calling this on an already-merged rule is free of surprises.
 */
export function cacheRuleOf(rules: RouteRule): CacheRule | false | undefined {
  const normalized = normalizeRouteRule(rules);
  if (normalized.cache === false) return false;
  if (normalized.cache === undefined && normalized.swr === undefined) {
    return undefined;
  }
  const base: CacheRule =
    typeof normalized.cache === "object" && normalized.cache !== null
      ? normalized.cache
      : {};
  if (normalized.swr === undefined) return base;
  const swr =
    typeof normalized.swr === "number"
      ? { maxAge: normalized.swr }
      : normalized.swr;
  return {
    ...base,
    maxAge: base.maxAge ?? swr.maxAge,
    staleMaxAge: base.staleMaxAge ?? swr.staleMaxAge ?? swr.maxAge,
    swr: true,
  };
}

/**
 * Run the rule pre-pass for one request.
 * Returns a response when a rule short-circuits (preflight/redirect/proxy).
 */
export async function applyRouteRulePrePass(
  ctx: HttpContext,
  rules: RouteRule
): Promise<Response | undefined> {
  const preflight = applyCorsRule(ctx, rules.cors);
  if (rules.headers !== undefined) ctx.setHeaders(rules.headers);
  if (preflight !== undefined) return preflight;
  const redirect = redirectResponse(ctx, rules.redirect);
  if (redirect !== undefined) return redirect;
  if (rules.proxy !== undefined) return proxyRequest(ctx, rules.proxy);
  return undefined;
}
