// @kwiva/testing — in-process test client (ADR-0024).
//
// `createTestClient` configures the `@kwiva/client` singleton with the
// in-process transport (`instance`) — the ADR-0013 D2 escape hatch, so no
// alternate client is ever constructed. The route map comes from options
// or from the generated `route-tree.gen.ts` under the app root.

import { join } from "node:path";
import { pathToFileURL } from "node:url";

import { initClient, type RouteMap, type TypedClient } from "@kwiva/client";

/** In-process server handle shape (`@kwiva/http`'s `AppServer` fits). */
export interface TestServerHandle {
  handle(request: Request): Promise<Response>;
}

/** Options for `createTestClient`. */
export interface TestClientOptions {
  /** App root to resolve the generated route tree from. */
  root?: string;
  /** Explicit route map (opts out of generation lookup). */
  routes?: RouteMap;
  /** Base URL for the in-process client (default `"http://localhost"`). */
  baseUrl?: string;
}

/** Load `routePaths` from the generated tree; `{}` when absent. */
async function loadGeneratedRoutes(root: string): Promise<RouteMap> {
  const file = join(root, "src", ".kwiva", "types", "route-tree.gen.ts");
  try {
    const mod = (await import(pathToFileURL(file).href)) as {
      routePaths?: RouteMap;
    };
    return mod.routePaths ?? {};
  } catch {
    return {};
  }
}

/**
 * Configure the client singleton to talk in-process to `server` (no
 * network) and return the configured typed client.
 */
export async function createTestClient(
  server: TestServerHandle,
  options: TestClientOptions = {}
): Promise<TypedClient> {
  const root = options.root ?? process.cwd();
  const routes = options.routes ?? (await loadGeneratedRoutes(root));
  return initClient({
    baseUrl: options.baseUrl ?? "http://localhost",
    routes,
    instance: server,
  });
}
