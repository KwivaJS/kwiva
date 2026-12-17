// Controller and server assembly helpers for the shared boot seam.

import type {
  ConfigDefinition,
  Kernel,
  Resolver,
  UnitRegistry,
} from "@kwivajs/core";
import { initI18n, resetI18n, validateLocaleConfig } from "@kwivajs/i18n";
import {
  bootApp,
  createHealthController,
  createServer,
  installServerFetch,
  resolveServerLimits,
  setServerConfig,
  validateHealthConfig,
  validateServerConfig,
  type AppServer,
  type Controller,
  type HealthCheckMap,
  type ManifestEntry,
  type OpenAPIOptions,
  type RestAccessContributor,
} from "@kwivajs/http";

import type { BootAppRootOptions } from "./boot-app-root";
import { configureServerQueryClient } from "./query-client";

/** Effective OpenAPI option: explicit wins, then `src/config/openapi.ts`. */
export function openApiOption(
  explicit: boolean | OpenAPIOptions | undefined,
  config: ConfigDefinition
): boolean | OpenAPIOptions | undefined {
  if (explicit !== undefined) return explicit;
  const section = config["openapi"];
  if (section === undefined) return undefined;
  if (section === false || section === true) return section;
  if (typeof section === "object") return section as OpenAPIOptions;
  return undefined;
}

export function isControllerLike(unit: unknown): boolean {
  return (
    typeof unit === "object" &&
    unit !== null &&
    Array.isArray((unit as { routes?: unknown }).routes)
  );
}

export function controllersFor(
  registry: UnitRegistry,
  panel?: { name: string; controller: Controller }
): Array<{ name: string; controller: Controller }> {
  const controllers = registry.controllers
    .filter((unit) => isControllerLike(unit.unit))
    .map((unit) => ({ name: unit.name, controller: unit.unit as Controller }));
  if (panel !== undefined) controllers.push(panel);
  return controllers;
}

/**
 * The health controller, when the app has health checks or a `health` config.
 * Mounted by the boot seam rather than discovered: the routes are framework
 * infrastructure, not app units.
 */
export function healthControllerFor(
  registry: UnitRegistry,
  config: ConfigDefinition
): { name: string; controller: Controller } | undefined {
  const section = config["health"];
  if (registry.health.length === 0 && section === undefined) return undefined;
  const checks: HealthCheckMap = Object.fromEntries(
    registry.health.map((unit) => [unit.name, unit.unit as never])
  );
  return {
    name: "HealthController",
    controller: createHealthController(checks, validateHealthConfig(section)),
  };
}

/**
 * All controllers the boot seam mounts: discovered units, Panel, then health.
 * Kept here so the boot function stays inside the function-size budget.
 */
export function bootControllers(
  registry: UnitRegistry,
  config: ConfigDefinition,
  panel?: { name: string; controller: Controller }
): Array<{ name: string; controller: Controller }> {
  const controllers = controllersFor(registry, panel);
  const health = healthControllerFor(registry, config);
  if (health !== undefined) controllers.push(health);
  return controllers;
}

export function bootServer(
  config: ConfigDefinition,
  port: number,
  options: BootAppRootOptions
): AppServer {
  const serverConfig = validateServerConfig(config["server"]);
  setServerConfig(serverConfig);
  return createServer({
    port,
    ...resolveServerLimits(serverConfig),
    ...options.serverLimits,
  });
}

/** Install locale catalogs from config; returns a reset disposer. */
export async function initLocale(
  config: ConfigDefinition,
  root: string
): Promise<() => void> {
  const section = config["locale"];
  if (section === undefined) return () => undefined;
  await initI18n(validateLocaleConfig(section), { root });
  return resetI18n;
}

/** Install the in-process fetch seam over a booted server. */
export function installServerFetchFor(server: AppServer): void {
  installServerFetch(
    async (request) =>
      (await server.handle(request)) ?? new Response(null, { status: 404 })
  );
}

/** Mount discovered controllers, pages, models and OpenAPI docs. */
export function mountApp(
  server: AppServer,
  kernel: Kernel,
  controllers: Array<{ name: string; controller: Controller }>,
  pagesController: Controller,
  options: BootAppRootOptions,
  models: object[] | undefined,
  restAccess?: RestAccessContributor
): ManifestEntry[] {
  const openAPI = openApiOption(options.openAPI, kernel.config);
  const manifest = bootApp(server, {
    appCtx: kernel.appCtx,
    macros: kernel.macros as never,
    // App-declared resolvers are stored on the app context by the kernel
    // (ADR-0138); the shared boot seam must forward them to every transport.
    resolvers: Object.entries(kernel.appCtx.resolve) as Array<
      [string, Resolver]
    >,
    controllers: [
      ...controllers,
      { name: "PagesController", controller: pagesController },
      ...(options.extraControllers ?? []),
    ],
    ...(models !== undefined ? { models } : {}),
    ...(options.enforceAutoRestPermissions !== undefined
      ? { enforceAutoRestPermissions: options.enforceAutoRestPermissions }
      : {}),
    ...(restAccess !== undefined ? { autoRestAccess: restAccess } : {}),
    ...(openAPI !== undefined ? { openAPI } : {}),
  });
  // Server-side query hooks discovered during SSR call routes in-process
  // through the client singleton; `createTestClient` may reconfigure it.
  configureServerQueryClient(server, manifest);
  return manifest;
}
