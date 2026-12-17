// createHealthHandler — mountable liveness/readiness routes.
//
// `path` is the cheap liveness endpoint (deployment.md: point process-manager
// liveness at `/health`); `readyPath` is the deeper readiness endpoint and
// `livePath` an explicit liveness alias. `mount(api)` registers the routes on a
// controller builder, so integrating is one call inside `defineController`.

import type { RouteHandler } from "../controller/define-controller";
import type { HttpContext } from "../pipeline/context";
import {
  healthResponse,
  livenessResponse,
  type HealthResponseOptions,
} from "./health-response";
import type { HealthCheckMap } from "./run-health-checks";

export interface HealthHandlerOptions extends Omit<
  HealthResponseOptions,
  "mode" | "http"
> {
  checks: HealthCheckMap;
  /** Liveness endpoint (default `/health`). */
  path?: string;
  /** Explicit liveness alias (default `${path}/live`). */
  livePath?: string;
  /** Readiness endpoint (default `${path}/ready`). */
  readyPath?: string;
}

/** One route descriptor, ready for a controller builder. */
export interface HealthRoute {
  method: "GET";
  path: string;
  handler: RouteHandler;
  summary: string;
}

/** The slice of ControllerBuilder that mounting needs. */
export interface HealthMountBuilder {
  get(
    path: string,
    handler: RouteHandler,
    macros?: Record<string, unknown>
  ): unknown;
}

export interface HealthHandler {
  kind: "health-handler";
  path: string;
  livePath: string;
  readyPath: string;
  routes: HealthRoute[];
  /** Liveness response (never touches dependencies). */
  live(): Response;
  /** Readiness response (runs the checks). */
  ready(http?: HttpContext): Promise<Response>;
  /** Register the routes on a controller builder. */
  mount(api: HealthMountBuilder): void;
}

/** Build the liveness/readiness routes for a set of named checks. */
export function createHealthHandler(
  options: HealthHandlerOptions
): HealthHandler {
  const path = options.path ?? "/health";
  const livePath = options.livePath ?? `${path}/live`;
  const readyPath = options.readyPath ?? `${path}/ready`;
  const checks = options.checks;
  const responseOptions: HealthResponseOptions = {};
  if (options.timeoutMs !== undefined)
    responseOptions.timeoutMs = options.timeoutMs;
  if (options.errorStatus !== undefined)
    responseOptions.errorStatus = options.errorStatus;

  const live = (): Response => livenessResponse();
  const ready = (http?: HttpContext): Promise<Response> =>
    healthResponse(
      checks,
      http === undefined ? responseOptions : { ...responseOptions, http }
    );

  // Map keyed by path: an explicit readiness path wins a collision with a
  // liveness path, and insertion order stays deterministic.
  const byPath = new Map<string, HealthRoute>();
  const add = (route: HealthRoute): void => {
    byPath.set(route.path, route);
  };
  add({
    method: "GET",
    path,
    handler: () => live(),
    summary: "Liveness probe",
  });
  add({
    method: "GET",
    path: livePath,
    handler: () => live(),
    summary: "Liveness probe",
  });
  add({
    method: "GET",
    path: readyPath,
    handler: (ctx) => ready(ctx),
    summary: "Readiness probe",
  });
  const routes = [...byPath.values()];

  return {
    kind: "health-handler",
    path,
    livePath,
    readyPath,
    routes,
    live,
    ready,
    mount(api) {
      for (const route of routes) api.get(route.path, route.handler);
    },
  };
}
