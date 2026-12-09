// Boot — compose a server from an app definition (the M8 CLI seam).
//
// Binds route ids, mounts controllers + model auto-routes, registers the
// pipeline hooks, and returns the route manifest. Discovery (which units)
// stays in M1's `assembleApp` / the CLI; boot takes explicit units.

import type { AppContext, Resolver } from "@kwiva/core";

import {
  bindRouteIds,
  resolveMiddlewareRefs,
  type Controller,
} from "../controller/define-controller";
import type { Middleware } from "../middleware/define-middleware";
import { expandMacros, type MacroDefinition } from "../controller/macros";
import { assembleManifest, type ManifestEntry } from "../manifest";
import { mountRoutes, registerPipeline } from "./mount";
import { mountAutoRoutes } from "./rest";
import { mountOpenAPI, type OpenAPIOptions } from "./openapi";
import { mountWsRoutes } from "../websocket/websocket";
import { getElysia, type AppServer } from "./server";

export interface BootOptions {
  controllers?: Array<{ name: string; controller: Controller }>;
  /** Named middleware groups resolvable from string refs on routes. */
  middlewareGroups?: Record<string, Middleware[]>;
  models?: object[];
  macros?: Record<string, MacroDefinition>;
  resolvers?: Array<[string, Resolver]>;
  appCtx: AppContext;
  /** Add `{plural}.{action}` abilities to generated model routes. */
  enforceAutoRestPermissions?: boolean;
  /** OpenAPI docs. `false` or `{ enabled: false }` disables mounting. */
  openAPI?: boolean | OpenAPIOptions;
}

/** Boot an AppServer: pipeline hooks, controllers, auto-routes → manifest. */
export function bootApp(
  server: AppServer,
  options: BootOptions
): ManifestEntry[] {
  const elysia = getElysia(server);
  registerPipeline(elysia);
  const bound: ManifestEntry[][] = [];
  for (const { name, controller } of options.controllers ?? []) {
    const routes = bindRouteIds(name, controller);
    // Expand app macros recorded raw on each route.
    for (const route of routes) {
      route.middleware = resolveMiddlewareRefs(
        route.middleware,
        options.middlewareGroups
      );
      const expanded = expandMacros(options.macros, route.macros);
      route.middleware.push(...expanded.middleware);
      route.beforeHandle.push(...expanded.beforeHandle);
      route.afterHandle.push(...expanded.afterHandle);
    }
    mountRoutes(elysia, routes, options.appCtx, options.resolvers);
    mountWsRoutes(elysia, routes, options.appCtx, options.resolvers);
    bound.push(routes);
  }
  if (options.models !== undefined) {
    const autoRoutes = mountAutoRoutes(elysia, options.models, {
      appCtx: options.appCtx,
      resolvers: options.resolvers,
      enforcePermissions: options.enforceAutoRestPermissions,
    });
    bound.push(autoRoutes);
  }
  const manifest = assembleManifest(bound);
  if (openApiEnabled(options.openAPI ?? true)) {
    const seed = typeof options.openAPI === "object" ? options.openAPI : {};
    mountOpenAPI(elysia, manifest, { ...seed, models: options.models });
  }
  return manifest;
}

/** `false` or `{ enabled: false }` disables; everything else stays enabled. */
function openApiEnabled(openAPI: boolean | OpenAPIOptions): boolean {
  if (openAPI === false) return false;
  if (openAPI === true) return true;
  return openAPI.enabled !== false;
}
