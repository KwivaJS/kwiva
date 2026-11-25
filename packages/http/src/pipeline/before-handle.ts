// Before-handle — the pipeline pre-pass compiled onto one Elysia
// `beforeHandle` per route: build the Kwiva ctx, validate input, run the
// middleware pre-pass, contract authorization, route hooks, and app
// resolvers (inside the stashed auth scope). `wrapHandler` reuses the stashed
// ctx for the handler pass.

import {
  authScopeOf,
  KwivaError,
  provideConfig,
  runWithAfterResponse,
  runWithAuth,
  runWithRequest,
  type AppContext,
} from "@kwiva/core";

import type { Middleware } from "../middleware/define-middleware";
import type { RouteDefinition } from "../controller/define-controller";
import type { HttpContext } from "./context";
import {
  applyHeaders,
  definedOverrides,
  getKwiva,
  hasHeaders,
  rawInputOf,
  sourceOf,
  stashKwiva,
  buildCtx,
} from "./context";
import { resolveBody, validateInput } from "./input";
import { validateOutput } from "./after-handle";
import { resolveBindings } from "./binding";
import { toSSEResponse } from "../stream";

export const CONTINUE = Symbol.for("kwiva.continue");

/** Run the middleware pre-pass; returns a Response to short-circuit or null. */
export async function runMiddleware(
  steps: Middleware[],
  ctx: HttpContext
): Promise<Response | null> {
  for (const middleware of steps) {
    let continued = false;
    const result = await middleware.step(ctx, (extended) => {
      continued = true;
      if (extended !== undefined && typeof extended === "object") {
        Object.assign(ctx, extended);
      }
      return CONTINUE as unknown;
    });
    if (result instanceof Response) return applyHeaders(ctx, result);
    if (!continued) {
      // Middleware never called `next()`: pipeline halts without a response.
      return null;
    }
  }
  return null;
}

/** Run per-request app resolvers into the ctx bag (shared by HTTP + WS). */
export async function applyResolvers(
  kwiva: HttpContext,
  resolvers: Array<[string, unknown]> | undefined
): Promise<void> {
  if (resolvers === undefined) return;
  const bag = kwiva as unknown as Record<string, unknown>;
  for (const [key, resolver] of resolvers) {
    const fn = resolver as (ctx: HttpContext) => unknown;
    bag[key] = await fn(kwiva);
  }
}

/** Build a fully-compiled beforeHandle for a route (pipeline pre-pass). */
export function compileBeforeHandle(
  route: RouteDefinition,
  app: AppContext,
  resolvers: Array<[string, unknown]> | undefined
): (elysiaCtx: object) => Promise<Response | void> {
  return async (elysiaCtx: object) => {
    const source = sourceOf(elysiaCtx);
    const runPipeline = async (): Promise<Response | void> => {
      source.body = await resolveBody(source);
      const prepare = route.contract?.request?.prepare;
      const overrides =
        prepare === undefined
          ? undefined
          : definedOverrides(await prepare(rawInputOf(source)));
      const input = validateInput(source, route, overrides);
      const kwiva = buildCtx(
        {
          request: source.request,
          params: source.params,
          query: source.query,
          body: source.body,
          store: source.store,
        },
        app,
        input
      );
      stashKwiva(elysiaCtx, kwiva);
      Object.assign(kwiva.store, app.state ?? {});
      Object.assign(kwiva, app.decorate ?? {});
      // Middleware pre-pass (Laravel-order: before middleware).
      // Refs are resolved at boot (`resolveMiddlewareRefs`); only concrete steps remain.
      const shortCircuit = await runMiddleware(
        route.middleware as Middleware[],
        kwiva
      );
      if (shortCircuit !== null) return shortCircuit;
      // Route model binding: after middleware (auth/tenancy), before hooks.
      await resolveBindings(route, kwiva);
      // Contract authorization: after middleware established the auth context,
      // before route hooks, resolvers, and the handler.
      const authorize = route.contract?.request?.authorize;
      if (authorize !== undefined) {
        const allowed = await authorize(kwiva);
        if (allowed !== true) throw new KwivaError("FORBIDDEN", "Forbidden");
      }
      // Route permission namespace (`permission: "posts.update"`). Enforced
      // through the auth-installed checker on AppContext when one is present.
      if (
        route.permission !== undefined &&
        app.permissions !== undefined &&
        (await app.permissions.can(kwiva, route.permission)) !== true
      ) {
        throw new KwivaError("FORBIDDEN", "Forbidden");
      }
      // Downstream phases run inside the stashed auth scope (when middleware
      // established one), so ambient `authorize()` keeps working in hooks,
      // resolvers, and the handler.
      const scope = authScopeOf(kwiva);
      const downstream = async (): Promise<Response | void> => {
        // Route-level beforeHandle hooks.
        for (const fn of route.beforeHandle) {
          const result = await fn(kwiva);
          if (result instanceof Response) return result;
        }
        // Per-request resolvers (app `resolve`).
        await applyResolvers(kwiva, resolvers);
      };
      if (scope === undefined) {
        const done = await downstream();
        if (done !== undefined) return done;
      } else {
        const done = await runWithAuth(scope, downstream);
        if (done !== undefined) return done;
      }
    };
    return provideConfig(app.config, () =>
      runWithRequest(source.request, runPipeline)
    );
  };
}

/** Wrap a route handler: reuse ctx, run handler, validate output, serialize. */
export function wrapHandler(
  route: RouteDefinition,
  app: AppContext,
  _resolvers: Array<[string, unknown]> | undefined
): (elysiaCtx: object) => Promise<unknown> {
  void app;
  void _resolvers;
  return async (elysiaCtx: object) => {
    const source = sourceOf(elysiaCtx);
    const kwiva = getKwiva(elysiaCtx);
    void source;
    // Re-enter the stashed auth scope around the handler (ambient checks).
    // After-response tasks (deferred dispatch, queued listeners) drain once
    // the handler produced its result.
    const scope = authScopeOf(kwiva);
    const runHandler = async (): Promise<unknown> => {
      const result =
        scope === undefined
          ? await route.handler?.(kwiva)
          : await runWithAuth(scope, () => route.handler?.(kwiva));
      if (result instanceof Response) return applyHeaders(kwiva, result);
      // Async iterables stream as SSE by default (output schemas don't apply).
      if (
        result !== null &&
        (typeof result === "object" || typeof result === "function") &&
        typeof (result as AsyncIterable<unknown>)[Symbol.asyncIterator] ===
          "function"
      ) {
        return applyHeaders(
          kwiva,
          toSSEResponse(result as AsyncIterable<unknown>)
        );
      }
      const response = route.contract?.response;
      let value = result;
      if (response?.transform !== undefined) {
        value = await response.transform(value);
      }
      if (route.output !== undefined) {
        const validated = await validateOutput(route.output, value);
        if (!validated.ok) {
          throw new KwivaError("INTERNAL", "Route output failed validation");
        }
        value = validated.value;
      }
      if (response?.status !== undefined) {
        if (response.status === 204)
          return applyHeaders(kwiva, new Response(null, { status: 204 }));
        return applyHeaders(
          kwiva,
          Response.json(value === undefined ? null : value, {
            status: response.status,
          })
        );
      }
      if (hasHeaders(kwiva))
        return applyHeaders(
          kwiva,
          Response.json(value === undefined ? null : value)
        );
      return value === undefined ? null : value;
    };
    return runWithAfterResponse(() =>
      provideConfig(kwiva.context.config, () =>
        runWithRequest(kwiva.request, runHandler)
      )
    );
  };
}
