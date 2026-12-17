// Controller and server assembly helpers for the shared boot seam.

import type { ConfigDefinition, UnitRegistry } from "@kwiva/core";
import { initI18n, resetI18n, validateLocaleConfig } from "@kwiva/i18n";
import {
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
} from "@kwiva/http";

import type { BootAppRootOptions } from "./boot-app-root";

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
