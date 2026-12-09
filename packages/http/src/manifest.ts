// Route manifest — the assembled route inventory (ids, paths, verbs,
// schemas, middleware, permission, WS flags). Feeds OpenAPI rendering,
// `kwiva route:list`, and M4's typed client. Assembled at boot from bound
// controllers + auto-routes; duplicate ids across controllers throw.

import type { RouteDefinition } from "./controller/define-controller";

export type ManifestEntry = RouteDefinition;

/**
 * Reject two routes mounting the same `method + fullPath`. Route ids are
 * already unique per controller; this catches collisions across global,
 * module and auto-REST sources after prefixes are applied.
 */
export function assertUniqueRoutePaths(
  routes: ReadonlyArray<RouteDefinition>
): void {
  // Page patterns are dispatch hints into the owned page matcher (see
  // ui/render/server.ts); they may intentionally share a path with a
  // controller route, where the engine's registration order decides.
  const isPageHint = (route: RouteDefinition): boolean =>
    route.routeId?.startsWith("page") === true;
  const seen = new Map<string, RouteDefinition>();
  for (const route of routes) {
    const key = `${route.method} ${route.fullPath}`;
    const previous = seen.get(key);
    if (
      previous !== undefined &&
      previous !== route &&
      !isPageHint(previous) &&
      !isPageHint(route)
    ) {
      const id = (entry: RouteDefinition): string =>
        entry.routeId ?? `${entry.method} ${entry.fullPath}`;
      throw new Error(
        `duplicate route ${key} ("${id(previous)}" vs "${id(route)}")`
      );
    }
    seen.set(key, route);
  }
}

/** Flatten bound controller routes + auto-route specs into one manifest. */
export function assembleManifest(
  entries: RouteDefinition[][]
): ManifestEntry[] {
  const seen = new Set<string>();
  const out: ManifestEntry[] = [];
  for (const routes of entries) {
    for (const route of routes) {
      if (route.routeId === undefined) {
        throw new Error(
          `route ${route.method} ${route.fullPath} has no id — bindRouteIds() first`
        );
      }
      if (seen.has(route.routeId)) {
        throw new Error(
          `duplicate route id "${route.routeId}" across controllers`
        );
      }
      seen.add(route.routeId);
      out.push(route);
    }
  }
  assertUniqueRoutePaths(out);
  return out;
}
