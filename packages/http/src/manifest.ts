// Route manifest — the assembled route inventory (ids, paths, verbs,
// schemas, middleware, permission, WS flags). Feeds OpenAPI rendering,
// `kwiva route:list`, and M4's typed client. Assembled at boot from bound
// controllers + auto-routes; duplicate ids across controllers throw.

import type { RouteDefinition } from "./controller/define-controller";

export type ManifestEntry = RouteDefinition;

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
  return out;
}
