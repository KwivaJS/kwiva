// Plain-route detection: a route that needs none of the pipeline phases
// beyond body read → handler → shape, computed once at boot.

import type { AppContext } from "@kwivajs/core";

import type { RouteDefinition } from "../controller/define-controller";
import type { Middleware } from "../middleware/define-middleware";
import type { InputParts } from "../pipeline/context";
import { compiledRulesFor, perRouteRules } from "../server/route-rules";

export function isEmpty(bag: Record<string, unknown> | undefined): boolean {
  return bag === undefined || Object.keys(bag).length === 0;
}

/**
 * A route that needs none of the pipeline phases beyond body read → handler →
 * shape. Computed once at boot so dispatch can branch on one boolean.
 */
export function isPlain(
  route: RouteDefinition,
  app: AppContext,
  chain: readonly Middleware[],
  parts: InputParts | undefined,
  resolvers: Array<[string, unknown]> | undefined
): boolean {
  // Route rules (inline or config-matched) need the full pipeline pre-pass.
  if (Object.keys(perRouteRules(route)).length > 0) return false;
  if (Object.keys(compiledRulesFor(app.config).config).length > 0) return false;
  if (route.method === "WS" || chain.length > 0) return false;
  if (parts !== undefined && Object.keys(parts).length > 0) return false;
  if (route.contract?.request?.prepare !== undefined) return false;
  if (route.contract?.request?.authorize !== undefined) return false;
  if (route.contract?.response?.transform !== undefined) return false;
  if (route.contract?.response?.status !== undefined) return false;
  if (route.permission !== undefined) return false;
  if (route.beforeHandle.length > 0 || route.afterHandle.length > 0)
    return false;
  if (
    (resolvers !== undefined && resolvers.length > 0) ||
    route.bind !== undefined
  ) {
    return false;
  }
  if (route.output !== undefined) return false;
  // Empty bags are the createAppContext default; only real entries need the
  // per-request merge.
  return isEmpty(app.state) && isEmpty(app.decorate);
}
