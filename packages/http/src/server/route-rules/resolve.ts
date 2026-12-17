// Rule resolution for a request: config section (or installed defaults)
// merged with the route's inline options.
//
// Precedence, lowest to highest:
//   1. matching `src/config/routes.ts` rules (least → most specific, then
//      path-only → method-scoped),
//   2. inline `RouteOptions` on the route (`headers`, `cache`, `proxy`,
//      `cors`, `redirect`),
//   3. `false` anywhere resets the inherited key.
//
// `app.config.routes` (or `routeRules`) is the config section; when the app
// carries none, the map installed with `installRouteRules` is used (tests and
// boot code install it once).

import { isRecord, type AppContext } from "@kwivajs/core";

import type { CorsOptions } from "../../middleware/cors";
import type { CacheRule } from "../http-cache";
import {
  compileRouteRules,
  mergeRouteRules,
  type CompiledRouteRules,
} from "./compile";
import type { RouteRule, RouteRulesConfig } from "./types";

const compiledBySection = new WeakMap<object, CompiledRouteRules>();
const EMPTY: CompiledRouteRules = compileRouteRules();
let installed: CompiledRouteRules | undefined;

/** Use `config` when the app does not carry a `routes` section. */
export function installRouteRules(config: RouteRulesConfig = {}): void {
  installed = compileRouteRules(config);
}

/** Drop the installed map (tests). */
export function resetRouteRules(): void {
  installed = undefined;
}

function rawSection(config: unknown): Record<string, unknown> | undefined {
  if (!isRecord(config)) return undefined;
  const section = config["routes"] ?? config["routeRules"];
  return isRecord(section) ? section : undefined;
}

/** Keep only object-valued entries (a stray scalar is ignored, not matched). */
function toRuleConfig(section: Record<string, unknown>): RouteRulesConfig {
  const out: RouteRulesConfig = {};
  for (const [key, value] of Object.entries(section)) {
    if (isRecord(value)) out[key] = value as RouteRule;
  }
  return out;
}

/** The compiled matcher for an app config (section cached by identity). */
export function compiledRulesFor(config: unknown): CompiledRouteRules {
  const section = rawSection(config);
  if (section === undefined) return installed ?? EMPTY;
  const cached = compiledBySection.get(section);
  if (cached !== undefined) return cached;
  const compiled = compileRouteRules(toRuleConfig(section));
  compiledBySection.set(section, compiled);
  return compiled;
}

/** Inline route options the rule layer understands. */
export interface RouteRuleCarrier {
  headers?: Record<string, string>;
  cache?: CacheRule | number | false;
  proxy?: string;
  cors?: boolean | CorsOptions;
  redirect?: string | { to: string; status?: number };
}

/** Project a route's inline options onto a rule (absent keys stay absent). */
export function perRouteRules(route: object): RouteRule {
  const carrier = route as RouteRuleCarrier;
  const out: RouteRule = {};
  if (carrier.headers !== undefined) out.headers = carrier.headers;
  if (carrier.cache !== undefined) out.cache = carrier.cache;
  if (carrier.proxy !== undefined) out.proxy = carrier.proxy;
  if (carrier.cors !== undefined) out.cors = carrier.cors;
  if (carrier.redirect !== undefined) out.redirect = carrier.redirect;
  return out;
}

/** Merged rules for one request: config matches, then inline overrides. */
export function resolveRouteRules(
  app: AppContext,
  route: object,
  request: Request
): RouteRule {
  const url = new URL(request.url);
  const matched = compiledRulesFor(app.config).match(
    request.method,
    url.pathname
  );
  const inline = perRouteRules(route);
  if (Object.keys(inline).length === 0) return matched;
  return mergeRouteRules(matched, inline);
}
