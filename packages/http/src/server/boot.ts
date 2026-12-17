// Boot — compose a server from an app definition (the M8 CLI seam).
//
// Binds route ids, mounts controllers + model auto-routes on the Kwiva HTTP
// engine, and returns the route manifest. Discovery (which units) stays in
// M1's `assembleApp` / the CLI; boot takes explicit units.

import type { AppContext, Resolver } from "@kwivajs/core";

import {
  bindRouteIds,
  resolveMiddlewareRefs,
  type Controller,
} from "../controller/define-controller";
import type { Middleware } from "../middleware/define-middleware";
import { expandMacros, type MacroDefinition } from "../controller/macros";
import { assembleManifest, type ManifestEntry } from "../manifest";
import { mountAutoRoutes, type RestAccessContributor } from "./rest";
import { mountOpenAPI, type OpenAPIOptions } from "./openapi";
import { engineOf, type AppServer } from "./server";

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
  /** Optional per-model access contribution (Panel field policy, row scope). */
  autoRestAccess?: RestAccessContributor;
  /** OpenAPI docs. `false` or `{ enabled: false }` disables mounting. */
  openAPI?: boolean | OpenAPIOptions;
  /**
   * Runs when no route matches (before the default 404); never for a 405.
   * The dev server uses it for the upstream proxy (PAR-057).
   */
  fallback?: (request: Request) => Response | Promise<Response>;
}

/** Boot an AppServer: controllers + auto-routes → engine → manifest. */
export function bootApp(
  server: AppServer,
  options: BootOptions
): ManifestEntry[] {
  if (options.fallback !== undefined) server.setFallback(options.fallback);
  const engine = engineOf(server);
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
    engine.addRoutes(routes, options.appCtx, options.resolvers);
    bound.push(routes);
  }
  if (options.models !== undefined) {
    const autoRoutes = mountAutoRoutes(server, options.models, {
      appCtx: options.appCtx,
      ...(options.resolvers !== undefined
        ? { resolvers: options.resolvers }
        : {}),
      ...(options.enforceAutoRestPermissions !== undefined
        ? { enforcePermissions: options.enforceAutoRestPermissions }
        : {}),
      ...(options.autoRestAccess !== undefined
        ? { access: options.autoRestAccess }
        : {}),
    });
    bound.push(autoRoutes);
  }
  const manifest = assembleManifest(bound);
  if (openApiEnabled(options.openAPI ?? true)) {
    const seed = typeof options.openAPI === "object" ? options.openAPI : {};
    mountOpenAPI(server, manifest, { ...seed, models: options.models });
  }
  return manifest;
}

/** `false` or `{ enabled: false }` disables; everything else stays enabled. */
function openApiEnabled(openAPI: boolean | OpenAPIOptions): boolean {
  if (openAPI === false) return false;
  if (openAPI === true) return true;
  return openAPI.enabled !== false;
}
