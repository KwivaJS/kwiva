// WebSocket upgrade — validate the upgrade handshake and run the Kwiva
// pipeline for it (input validation, middleware, resolvers). The upgrade is a
// bodyless GET: only query/params/headers contract sections apply.
//
// Verified against `elysia@2.0.0-beta.30` + `elysia/websocket`:
// - `beforeHandle` fires on the upgrade handshake AND per message; the
//   upgrade pass is the one with `body === undefined`. Only the upgrade pass
//   runs the Kwiva pipeline. Returning a `Response` rejects the upgrade with
//   that HTTP response.
// - Never mutate `elysiaCtx.store` in the WS `beforeHandle` (breaks the
//   upgrade); the Kwiva ctx is carried upgrade → `open` in a WeakMap keyed by
//   the upgrade `Request` (identity is shared: `ws.data.elysia.request`).

import {
  authScopeOf,
  provideConfig,
  runWithAuth,
  runWithContext,
  runWithRequest,
  type AppContext,
  type QueryValues,
} from "@kwiva/core";

import type { RouteDefinition } from "../controller/define-controller";
import type { Middleware } from "../middleware/define-middleware";
import {
  buildCtx,
  headersRecord,
  paramsOf,
  splitInput,
  type HttpContext,
} from "../pipeline/context";
import { parsePart } from "../pipeline/input";
import { toErrorResponse } from "../pipeline/error-map";
import { applyResolvers, runMiddleware } from "../pipeline/before-handle";

export interface UpgradeSource {
  body?: unknown;
  request?: Request;
  params?: Record<string, string | undefined>;
  query?: QueryValues;
}

/** Upgrade-built Kwiva ctx, carried to `open` by upgrade-Request identity. */
export const upgraded = new WeakMap<Request, HttpContext>();

/**
 * Validate the upgrade request. A WS upgrade is a bodyless GET: only the
 * query/params/headers contract sections apply (body/cookie sections, if
 * declared, are skipped by design).
 */
async function validateUpgradeInput(
  route: RouteDefinition,
  source: {
    params: Record<string, string>;
    query: Record<string, unknown>;
    headers: Headers;
  }
): Promise<{
  params: Record<string, string>;
  query: Record<string, unknown>;
  body: null;
}> {
  let params = source.params;
  let query = source.query;
  if (route.input !== undefined) {
    const parts = splitInput(route.input);
    if (parts.query !== undefined) {
      query = (await parsePart("query", parts.query, source.query)) as Record<
        string,
        unknown
      >;
    }
    if (parts.params !== undefined) {
      params = (await parsePart(
        "params",
        parts.params,
        source.params
      )) as Record<string, string>;
    }
    if (parts.headers !== undefined) {
      await parsePart("headers", parts.headers, headersRecord(source.headers));
    }
  }
  return { params, query, body: null };
}

/**
 * Run hooks + resolvers, re-entering the auth scope middleware established
 * (mirrors the HTTP pipeline's downstream pass).
 */
async function runDownstream(
  route: RouteDefinition,
  kwiva: HttpContext,
  resolvers: Array<[string, unknown]> | undefined
): Promise<Response | void> {
  const downstream = async (): Promise<Response | void> => {
    for (const fn of route.beforeHandle) {
      const result = await fn(kwiva);
      if (result instanceof Response) return result;
    }
    await applyResolvers(kwiva, resolvers);
  };
  const scope = authScopeOf(kwiva);
  if (scope === undefined) return downstream();
  return runWithAuth(scope, downstream);
}

/** Build the upgrade ctx, run the pre-pass, and stash it for `open`. */
async function runUpgrade(
  route: RouteDefinition,
  app: AppContext,
  resolvers: Array<[string, unknown]> | undefined,
  source: UpgradeSource,
  request: Request
): Promise<Response | void> {
  const rawQuery = source.query ?? {};
  const validated = await validateUpgradeInput(route, {
    params: paramsOf(source.params),
    query: rawQuery,
    headers: request.headers,
  });
  const kwiva = buildCtx(
    {
      request,
      params: validated.params,
      query: rawQuery,
      body: undefined,
      store: {},
    },
    app,
    {
      params: validated.params,
      query: validated.query,
      body: validated.body,
    }
  );
  Object.assign(kwiva.store, app.state ?? {});
  Object.assign(kwiva, app.decorate ?? {});
  const shortCircuit = await runMiddleware(
    route.middleware as Middleware[],
    kwiva
  );
  if (shortCircuit !== null) return shortCircuit;
  const done = await runDownstream(route, kwiva, resolvers);
  if (done !== undefined) return done;
  upgraded.set(request, kwiva);
}

/** Run the Kwiva pipeline for the upgrade handshake (auth gate lives here). */
export function compileWsBeforeHandle(
  route: RouteDefinition,
  app: AppContext,
  resolvers: Array<[string, unknown]> | undefined
): (elysiaCtx: object) => Promise<Response | void> {
  return async (elysiaCtx: object) => {
    const source = elysiaCtx as UpgradeSource;
    // Per-message passes carry the message as `body`; only the upgrade
    // pass (no body) runs the pipeline.
    if (source.body !== undefined) return;
    const request = source.request ?? new Request("http://localhost");
    try {
      // Same ambient scopes as the HTTP pipeline: config, request, app
      // context (loadService), then the stashed auth scope downstream.
      return await provideConfig(app.config, () =>
        runWithRequest(request, () =>
          runWithContext(app, () =>
            runUpgrade(route, app, resolvers, source, request)
          )
        )
      );
    } catch (error) {
      const requestId = request.headers.get("x-request-id") ?? undefined;
      return toErrorResponse(error, requestId);
    }
  };
}
