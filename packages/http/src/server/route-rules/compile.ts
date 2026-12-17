// Rule matching and least-to-most-specific merging (rou3-backed).
//
// Every `pattern: rule` pair is registered in a rou3 router under its method
// bucket ("" = every method). `findAllRoutes` returns matches in rou3's
// documented least-to-most-specific order, so merging is a single fold.
// Method-scoped keys are a second fold on top of the path rules: a `GET`
// rule always layers over a path-only rule, even when the path rule is
// narrower. `false` at any level removes the inherited key.

import { addRoute, createRouter, findAllRoutes } from "rou3";

import type { CacheRule } from "../http-cache";
import type { RouteRule, RouteRulesConfig } from "./types";

interface RuleEntry {
  readonly rule: RouteRule;
  /** Registered method ("" for path-only rules). */
  readonly method: string;
}

/** A compiled matcher over one rules map. */
export interface CompiledRouteRules {
  readonly config: RouteRulesConfig;
  /** Merged rules for one request ({} when nothing matches). */
  match(method: string, pathname: string): RouteRule;
}

/** Split `"GET /api/**"` into its method and path (`"/api/**"` alone too). */
export function splitRuleKey(key: string): { method?: string; path: string } {
  const trimmed = key.trim();
  const match = /^([A-Za-z]+)\s+(.*)$/.exec(trimmed);
  if (match === null) {
    return { path: trimmed.startsWith("/") ? trimmed : `/${trimmed}` };
  }
  const path = match[2] ?? "";
  return {
    method: (match[1] ?? "").toUpperCase(),
    path: path.startsWith("/") ? path : `/${path}`,
  };
}

function isReset(value: unknown): boolean {
  return value === false;
}

/** One year in seconds: the cache lifetime implied by `static: true`. */
export const STATIC_MAX_AGE = 60 * 60 * 24 * 365;

/**
 * Whole seconds from a shorthand value. Invalid values (negative, NaN,
 * Infinity, or a non-number such as a string from a raw config file) return
 * `undefined` so callers can ignore them instead of caching forever.
 */
function seconds(value: unknown): number | undefined {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) {
    return undefined;
  }
  return Math.floor(value);
}

/** Fold a cache object over a prior one; a reset (`false`) is not a base. */
function mergeCache(
  base: CacheRule | false | undefined,
  next: CacheRule
): CacheRule {
  return base === undefined || base === false ? next : { ...base, ...next };
}

/** The object form of a cache value (shorthands are normalized before use). */
function cacheObject(
  value: CacheRule | number | false | undefined
): CacheRule | undefined {
  return typeof value === "object" && value !== null ? value : undefined;
}

/**
 * Normalize one rule's shorthand keys into the canonical shape:
 *
 * - `cache: n` → `{ maxAge: n }`
 * - `isr: n` → `{ maxAge: n, swr: true }`
 * - `static: true` → `prerender: true` plus a one-year cache
 *
 * Within a single layer cache sources fold lowest to highest:
 * `static` → `isr` → `cache: n` → `cache: {...}` → `cache: false`, so an
 * explicit object field wins over a shorthand and `false` always resets.
 * Invalid shorthands are ignored (any inherited value stays untouched), and
 * `static: false` only emits a `prerender: false` reset marker. The shorthand
 * keys are consumed, which makes normalization idempotent.
 */
export function normalizeRouteRule(rule: RouteRule): RouteRule {
  const hasShorthand =
    rule.isr !== undefined ||
    rule.static !== undefined ||
    typeof rule.cache === "number";
  if (!hasShorthand) return rule;

  const out: RouteRule = { ...rule };
  delete out.isr;
  delete out.static;
  let cache: CacheRule | false | undefined;
  let prerender = rule.prerender;
  if (rule.static === true) {
    cache = { maxAge: STATIC_MAX_AGE };
    if (prerender === undefined) prerender = true;
  } else if (rule.static === false && prerender === undefined) {
    prerender = false;
  }
  const isr = seconds(rule.isr);
  if (isr !== undefined) {
    cache = { ...mergeCache(cache, { maxAge: isr }), swr: true };
  }
  if (typeof rule.cache === "number") {
    const maxAge = seconds(rule.cache);
    if (maxAge !== undefined) cache = mergeCache(cache, { maxAge });
  } else if (rule.cache === false) {
    cache = false;
  } else if (rule.cache !== undefined && typeof rule.cache === "object") {
    cache = mergeCache(cache, rule.cache);
  }
  if (cache === undefined) delete out.cache;
  else out.cache = cache;
  if (prerender === undefined) delete out.prerender;
  else out.prerender = prerender;
  return out;
}

/** Merge one rule over the accumulated one (headers/cache merge, others win). */
export function mergeRouteRules(base: RouteRule, next: RouteRule): RouteRule {
  const out: RouteRule = { ...normalizeRouteRule(base) };
  const incoming = normalizeRouteRule(next);
  if (incoming.headers !== undefined) {
    if (isReset(incoming.headers)) delete out.headers;
    else out.headers = { ...out.headers, ...incoming.headers };
  }
  if (incoming.cors !== undefined) {
    const prior = out.cors;
    if (incoming.cors === false) delete out.cors;
    else if (
      incoming.cors === true ||
      typeof prior !== "object" ||
      typeof incoming.cors !== "object"
    ) {
      out.cors = incoming.cors;
    } else {
      out.cors = { ...prior, ...incoming.cors };
    }
  }
  if (incoming.cache !== undefined) {
    // `false` is kept as an explicit "disabled" marker: it also cancels an
    // inherited `swr` shorthand, while a later `cache: {...}` re-enables.
    if (incoming.cache === false) out.cache = false;
    else {
      const nextCache = cacheObject(incoming.cache);
      const prior = cacheObject(out.cache);
      if (nextCache !== undefined) {
        out.cache =
          prior === undefined ? nextCache : { ...prior, ...nextCache };
      }
    }
  }
  assignPlain(out, "redirect", incoming.redirect);
  assignPlain(out, "proxy", incoming.proxy);
  assignPlain(out, "swr", incoming.swr);
  assignPlain(out, "prerender", incoming.prerender);
  return out;
}

/** Override-or-reset for single-valued keys. */
function assignPlain<K extends "redirect" | "proxy" | "swr" | "prerender">(
  out: RouteRule,
  key: K,
  next: RouteRule[K]
): void {
  if (next === undefined) return;
  if (isReset(next)) {
    delete out[key];
    return;
  }
  out[key] = next;
}

/** Merge one method's matching rules, least to most specific. */
function fold(
  router: ReturnType<typeof createRouter<RuleEntry>>,
  method: string,
  pathname: string,
  merged: RouteRule,
  onlyMethod: string
): RouteRule {
  let out = merged;
  for (const hit of findAllRoutes(router, method, pathname)) {
    if (hit.data.method !== onlyMethod) continue;
    out = mergeRouteRules(out, hit.data.rule);
  }
  return out;
}

/** Compile a rules map once; `match` is a pure lookup afterwards. */
export function compileRouteRules(
  config: RouteRulesConfig = {}
): CompiledRouteRules {
  const router = createRouter<RuleEntry>();
  for (const [key, rule] of Object.entries(config)) {
    if (rule === undefined || rule === null) continue;
    const parsed = splitRuleKey(key);
    addRoute(router, parsed.method ?? "", parsed.path, {
      rule,
      method: parsed.method ?? "",
    });
  }
  return {
    config,
    match(method, pathname) {
      const upper = method === "" ? "GET" : method.toUpperCase();
      const path = pathname.startsWith("/") ? pathname : `/${pathname}`;
      // Path-only rules first, then the method's own rules layered on top.
      let merged = fold(router, "", path, {}, "");
      if (upper === "HEAD") merged = fold(router, "GET", path, merged, "GET");
      return fold(router, upper, path, merged, upper);
    },
  };
}
