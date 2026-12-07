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

import type { AppContext, QueryValues } from "@kwiva/core";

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
function validateUpgradeInput(
  route: RouteDefinition,
  source: {
    params: Record<string, string>;
    query: Record<string, unknown>;
    headers: Headers;
  }
): {
  params: Record<string, string>;
  query: Record<string, unknown>;
  body: null;
} {
  let params = source.params;
  let query = source.query;
  if (route.input !== undefined) {
    const parts = splitInput(route.input);
    if (parts.query !== undefined) {
      query = parsePart("query", parts.query, source.query) as Record<
        string,
        unknown
      >;
    }
    if (parts.params !== undefined) {
      params = parsePart("params", parts.params, source.params) as Record<
        string,
        string
      >;
    }
    if (parts.headers !== undefined) {
      parsePart("headers", parts.headers, headersRecord(source.headers));
    }
  }
  return { params, query, body: null };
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
    try {
      const request = source.request ?? new Request("http://localhost");
      const rawQuery = source.query ?? {};
      const validated = validateUpgradeInput(route, {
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
      for (const fn of route.beforeHandle) {
        const result = await fn(kwiva);
        if (result instanceof Response) return result;
      }
      await applyResolvers(kwiva, resolvers);
      upgraded.set(request, kwiva);
    } catch (error) {
      const requestId = (source.request?.headers.get("x-request-id") ??
        undefined) as string | undefined;
      return toErrorResponse(error, requestId);
    }
  };
}
