// Route mounting — register the global pipeline hooks (error contract +
// shutdown) and mount compiled controller routes onto Elysia. Each route
// registers one `beforeHandle` (full Kwiva pipeline), the handler wrapper,
// and one `afterHandle`.

import { Elysia } from "elysia";

import { KwivaError, type AppContext } from "@kwiva/core";

import type { MacroHooks } from "../controller/macros";
import {
  routeDetail,
  type RouteDefinition,
} from "../controller/define-controller";
import { applyHeaders, tryGetKwiva } from "../pipeline/context";
import { toErrorResponse } from "../pipeline/error-map";
import { compileBeforeHandle, wrapHandler } from "../pipeline/before-handle";
import { compileAfterHandle } from "../pipeline/after-handle";
import { callRoute } from "./dispatch";

export interface PipelineMacros {
  fromExpansion(expansion: MacroHooks): void;
}

/** Register global pipeline hooks (error contract + shutdown). */
export function registerPipeline(app: Elysia): void {
  app.onError((elysiaCtx) => {
    const { error, request } = elysiaCtx as {
      error: unknown;
      request: Request;
    };
    // A thrown Response is an intentional result (e.g. a custom 404 from a
    // handler) — pass it through instead of rewriting it.
    if (error instanceof Response) return error;
    const requestId =
      request.headers.get("x-request-id") ??
      (error as { requestId?: string }).requestId;
    // Elysia's own 404s carry status 404 — map to the contract shape.
    const response =
      (error as { status?: number }).status === 404
        ? toErrorResponse(
            new KwivaError("NOT_FOUND", "Not found"),
            requestId ?? undefined
          )
        : toErrorResponse(error, requestId ?? undefined);
    // Keep staged headers on error paths (CORS, rate-limit quotas).
    const kwiva = tryGetKwiva(elysiaCtx as object);
    return kwiva === undefined ? response : applyHeaders(kwiva, response);
  });
  app.onStop(() => {
    // Flush request logs / release request-scoped resources (M5 sessions).
  });
}

/** Mount a synthetic OPTIONS route when the path carries CORS middleware. */
function mountPreflight(
  app: Elysia,
  route: RouteDefinition,
  seen: Set<string>,
  appCtx: AppContext,
  resolvers?: Array<[string, unknown]>
): void {
  const hasCors = route.middleware.some(
    (step) => typeof step === "object" && step.preflight === true
  );
  if (!hasCors || seen.has(route.fullPath)) return;
  seen.add(route.fullPath);
  callRoute(
    app,
    "OPTIONS",
    route.fullPath,
    { beforeHandle: compileBeforeHandle(route, appCtx, resolvers) },
    wrapHandler(route, appCtx, resolvers)
  );
}

/**
 * Mount compiled routes onto Elysia. Each route registers one `beforeHandle`
 * (full Kwiva pipeline), the handler wrapper, and one `afterHandle`.
 */
export function mountRoutes(
  app: Elysia,
  routes: RouteDefinition[],
  appCtx: AppContext,
  resolvers?: Array<[string, unknown]>
): void {
  const preflight = new Set<string>();
  for (const route of routes) {
    if (route.method === "WS") continue; // mounted by websocket/ (M3 3.5)
    mountPreflight(app, route, preflight, appCtx, resolvers);
    callRoute(
      app,
      route.method,
      route.fullPath,
      {
        // Docs-only metadata: no runtime schemas, so Elysia never validates
        // (the pipeline in `beforeHandle` stays authoritative).
        detail: routeDetail(route),
        beforeHandle: compileBeforeHandle(route, appCtx, resolvers),
        afterHandle:
          route.afterHandle.length > 0 ? compileAfterHandle(route) : undefined,
      },
      wrapHandler(route, appCtx, resolvers)
    );
  }
}
