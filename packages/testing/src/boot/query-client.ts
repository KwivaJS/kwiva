// Server query wiring for page rendering.
//
// `@kwivajs/client` owns TanStack Query; this seam hands the UI renderer the
// opaque lifecycle adapter and points the typed-client singleton at the
// booted server so query hooks discovered during SSR call routes in-process.

import {
  createQueryRendering,
  initClient,
  type RouteMap,
  type SsrQueryRendering,
} from "@kwivajs/client";
import type { AppServer, ManifestEntry } from "@kwivajs/http";

/** The query-rendering adapter passed to the pages controller. */
export function serverQueryRendering(): SsrQueryRendering {
  return createQueryRendering();
}

/** Route map for server-side query rendering, derived from the manifest. */
function routeMapFromManifest(manifest: ManifestEntry[]): RouteMap {
  const routes: RouteMap = {};
  for (const entry of manifest) {
    if (entry.routeId !== undefined) {
      routes[entry.routeId] = {
        method: entry.method,
        path: entry.fullPath,
      };
    }
  }
  return routes;
}

/**
 * Configure the client singleton for in-process SSR query calls.
 * `createTestClient` may reconfigure it later; boot shutdown resets it.
 */
export function configureServerQueryClient(
  server: AppServer,
  manifest: ManifestEntry[]
): void {
  initClient({
    baseUrl: "http://localhost",
    routes: routeMapFromManifest(manifest),
    instance: server,
  });
}
