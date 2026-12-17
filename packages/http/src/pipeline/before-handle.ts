// Before-handle — the handle-phase pre-pass compiled per route: build the
// Kwiva ctx, validate input, run the middleware pre-pass, contract
// authorization, route hooks, and app resolvers (inside the stashed auth
// scope). `wrapHandler` reuses the stashed ctx for the handler pass.

import {
  authScopeOf,
  KwivaError,
  provideConfig,
  runWithAfterResponse,
  runWithAuth,
  runWithContext,
  runWithRequest,
  type AppContext,
} from "@kwivajs/core";

import type { Middleware } from "../middleware/define-middleware";
import type { RouteDefinition } from "../controller/define-controller";
import type {
  ContractAuthorize,
  ContractPrepare,
} from "../controller/define-contract";
import type { HttpContext, InputParts } from "./context";
import {
  applyHeaders,
  definedOverrides,
  getKwiva,
  hasHeaders,
  rawInputOf,
  sourceOf,
  splitInput,
  stashKwiva,
  buildCtx,
} from "./context";
import { resolveBody, validateInput } from "./input";
import { validateOutput } from "../engine/validation";
import { applyResolvers, runMiddleware } from "../engine/middleware";
import { resolveBindings } from "./binding";
import { toSSEResponse } from "../stream";
import {
  applyRouteRulePrePass,
  attachRouteRules,
  cacheRuleOf,
  resolveRouteRules,
  routeRulesFor,
} from "../server/route-rules";
import { cachedHandler } from "../server/http-cache";

/** Route-level work resolved once at mount instead of on every request. */
export interface CompiledPass {
  readonly parts: InputParts | undefined;
  readonly middleware: Middleware[];
  readonly hooks: RouteDefinition["beforeHandle"];
  readonly authorize: ContractAuthorize | undefined;
  readonly permission: string | undefined;
  readonly prepare: ContractPrepare | undefined;
  readonly resolvers: Array<[string, unknown]> | undefined;
  readonly state: Record<string, unknown> | undefined;
  readonly decorate: Record<string, unknown> | undefined;
}

/** Compile a route's pipeline (H-3/H-5/H-7); callbacks and refs stay live. */
export function compilePass(
  route: RouteDefinition,
  app: AppContext,
  resolvers: Array<[string, unknown]> | undefined
): CompiledPass {
  return {
    parts: route.input === undefined ? undefined : splitInput(route.input),
    middleware: route.middleware as Middleware[],
    hooks: route.beforeHandle,
    authorize: route.contract?.request?.authorize,
    permission: route.permission,
    prepare: route.contract?.request?.prepare,
    resolvers,
    state: app.state,
    decorate: app.decorate,
  };
}

/** Middleware → bindings → authorization → hooks → resolvers (inside context scope). */
async function runPipelineSteps(
  compiled: CompiledPass,
  route: RouteDefinition,
  app: AppContext,
  kwiva: HttpContext
): Promise<Response | void> {
  // Middleware pre-pass (Laravel-order: before middleware).
  // Refs are resolved at boot (`resolveMiddlewareRefs`); only concrete steps remain.
  const shortCircuit = await runMiddleware(compiled.middleware, kwiva);
  if (shortCircuit !== null) return shortCircuit;
  // Route model binding: after middleware (auth/tenancy), before hooks.
  await resolveBindings(route, kwiva);
  // Contract authorization: after middleware established the auth context,
  // before route hooks, resolvers, and the handler.
  const authorize = compiled.authorize;
  if (authorize !== undefined) {
    const allowed = await authorize(kwiva);
    if (allowed !== true) throw new KwivaError("FORBIDDEN", "Forbidden");
  }
  // Route permission namespace (`permission: "posts.update"`). The checker
  // lives on AppContext and is read at request time, so installing auth after
  // mounting still enables enforcement (no mount-time snapshot).
  if (
    compiled.permission !== undefined &&
    app.permissions !== undefined &&
    (await app.permissions.can(kwiva, compiled.permission)) !== true
  ) {
    throw new KwivaError("FORBIDDEN", "Forbidden");
  }
  // Downstream phases run inside the stashed auth scope (when middleware
  // established one), so ambient `authorize()` keeps working in hooks,
  // resolvers, and the handler.
  const scope = authScopeOf(kwiva);
  const downstream = async (): Promise<Response | void> => {
    // Route-level beforeHandle hooks.
    for (const fn of compiled.hooks) {
      const result = await fn(kwiva);
      if (result instanceof Response) return result;
    }
    // Per-request resolvers (app `resolve`).
    await applyResolvers(kwiva, compiled.resolvers);
  };
  if (scope === undefined) {
    const done = await downstream();
    if (done !== undefined) return done;
  } else {
    const done = await runWithAuth(scope, downstream);
    if (done !== undefined) return done;
  }
}

/** Build a fully-compiled beforeHandle for a route (pipeline pre-pass). */
export function compileBeforeHandle(
  route: RouteDefinition,
  app: AppContext,
  resolvers: Array<[string, unknown]> | undefined
): (engineCtx: object) => Promise<Response | void> {
  const compiled = compilePass(route, app, resolvers);
  return async (engineCtx: object) => {
    const source = sourceOf(engineCtx);
    const runPipeline = async (): Promise<Response | void> => {
      source.body = await resolveBody(source);
      const prepare = compiled.prepare;
      const overrides =
        prepare === undefined
          ? undefined
          : definedOverrides(await prepare(rawInputOf(source)));
      const input = await validateInput(
        source,
        route,
        overrides,
        compiled.parts
      );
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
      stashKwiva(engineCtx, kwiva);
      if (compiled.state !== undefined)
        Object.assign(kwiva.store, compiled.state);
      if (compiled.decorate !== undefined)
        Object.assign(kwiva, compiled.decorate);
      // Route rules: cors → headers → redirect → proxy. The cache phase wraps
      // the handler in `wrapHandler`, so it runs after these short-circuits
      // and immediately before the route handler. Rules stay readable
      // downstream through `routeRulesFor(ctx)`.
      const rules = resolveRouteRules(app, route, source.request);
      attachRouteRules(kwiva, rules);
      const ruleResponse = await applyRouteRulePrePass(kwiva, rules);
      if (ruleResponse !== undefined) return applyHeaders(kwiva, ruleResponse);
      // Everything after ctx construction runs inside the ambient app-context
      // scope, so middleware, hooks, resolvers and handlers can call
      // `loadService(Factory)` without threading the context through.
      return runWithContext(app, () =>
        runPipelineSteps(compiled, route, app, kwiva)
      );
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
): (engineCtx: object) => Promise<unknown> {
  void app;
  void _resolvers;
  return async (engineCtx: object) => {
    const kwiva = getKwiva(engineCtx);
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
    // Cache phase: between the rule pre-pass and the handler. A hit replays
    // without running the handler; a miss stores the shaped response.
    const cacheRule = cacheRuleOf(routeRulesFor(kwiva));
    const run =
      cacheRule === undefined || cacheRule === false
        ? runHandler
        : () => cachedHandler(() => runHandler(), cacheRule)(kwiva);
    return runWithAfterResponse(() =>
      provideConfig(kwiva.context.config, () =>
        runWithRequest(kwiva.request, () => runWithContext(kwiva.context, run))
      )
    );
  };
}
