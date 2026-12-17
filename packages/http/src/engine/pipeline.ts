// Route execution pipeline — the single dispatch path:
// parse declared input → validate Standard Schema sections → middleware
// pre-pass → bindings → authorize/permission → hooks/resolvers → handler →
// shape/status/headers → after hooks, all under one error boundary.

import {
  authScopeOf,
  KwivaError,
  provideConfig,
  runWithAfterResponse,
  runWithAuth,
  runWithContext,
  runWithRequest,
  type AppContext,
  type QueryValues,
} from "@kwiva/core";

import type { RouteDefinition } from "../controller/define-controller";
import type {
  ContractAuthorize,
  ContractPrepare,
} from "../controller/define-contract";
import type { Middleware } from "../middleware/define-middleware";
import type {
  HttpContext,
  HttpInput,
  InputParts,
  RequestIpSource,
} from "../pipeline/context";
import {
  definedOverrides,
  paramsOf,
  rawInputOf,
  splitInput,
} from "../pipeline/context";
import { validateInput } from "../pipeline/input";
import { resolveBindings } from "../pipeline/binding";
import { applyHeaders } from "../pipeline/headers";
import { toSSEResponse } from "../stream";
import { readBody, captureRawBody } from "./body";
import { createHttpContext, queryOf } from "./context";
import { runChain } from "./chain";
import { errorResponse } from "./errors";
import { dispatchPlain, isAsyncIterable, isThenable } from "./fast-path";
import { applyResolvers } from "./middleware";
import { toResponse } from "./responses";
import { validateOutput } from "./validation";
import {
  applyRouteRulePrePass,
  attachRouteRules,
  cacheRuleOf,
  compiledRulesFor,
  perRouteRules,
  resolveRouteRules,
  routeRulesFor,
} from "../server/route-rules";
import { cachedHandler } from "../server/http-cache";

/** A route compiled once at boot: schemas split, refs resolved, chain frozen. */
export interface CompiledRoute {
  readonly method: string;
  readonly path: string;
  readonly definition: RouteDefinition;
  readonly app: AppContext;
  readonly parts: InputParts | undefined;
  readonly chain: readonly Middleware[];
  readonly hooks: RouteDefinition["beforeHandle"];
  readonly after: RouteDefinition["afterHandle"];
  readonly authorize: ContractAuthorize | undefined;
  readonly permission: string | undefined;
  readonly prepare: ContractPrepare | undefined;
  readonly resolvers: Array<[string, unknown]> | undefined;
  readonly state: Record<string, unknown> | undefined;
  readonly decorate: Record<string, unknown> | undefined;
  /** Raw wire-byte capture requested by a `rawBody()` middleware step. */
  readonly captureRawBody: { maxBytes?: number } | undefined;
  /** No middleware/validation/contract/hooks/bindings/resolvers/permission. */
  readonly plain: boolean;
  /** Input sections or a `prepare` hook exist, so validation must run. */
  readonly validates: boolean;
}

/** Per-request execution options supplied by the kernel. */
export interface DispatchOptions {
  /** Bun server (socket address); absent for in-process handle.
   *  Required for a WebSocket upgrade. */
  readonly server?: RequestIpSource | null;
  /** WebSocket upgrade callback; returning undefined accepts the upgrade. */
  readonly onUpgrade?: (ctx: HttpContext) => Response | undefined;
}

/** WS handshakes are bodyless GETs: only query/params/headers validate. */
function wsParts(parts: InputParts): InputParts {
  return {
    ...(parts.query !== undefined ? { query: parts.query } : {}),
    ...(parts.params !== undefined ? { params: parts.params } : {}),
    ...(parts.headers !== undefined ? { headers: parts.headers } : {}),
  };
}

/** Compile a route definition into its immutable execution record. */
export function compileRoute(
  route: RouteDefinition,
  app: AppContext,
  resolvers?: Array<[string, unknown]>
): CompiledRoute {
  const split = route.input === undefined ? undefined : splitInput(route.input);
  const parts =
    split === undefined || route.method !== "WS" ? split : wsParts(split);
  const chain = route.middleware as Middleware[];
  const after: RouteDefinition["afterHandle"] = [
    ...route.afterHandle,
    ...chain.flatMap((step) => (step.after === undefined ? [] : [step.after])),
  ];
  const captureRawBody = chain.find(
    (step) => step.rawBody !== undefined
  )?.rawBody;
  return {
    method: route.method,
    path: route.fullPath,
    definition: route,
    app,
    parts,
    chain,
    hooks: route.beforeHandle,
    after,
    authorize: route.contract?.request?.authorize,
    permission: route.permission,
    prepare: route.contract?.request?.prepare,
    resolvers,
    state: isEmpty(app.state) ? undefined : app.state,
    decorate: isEmpty(app.decorate) ? undefined : app.decorate,
    captureRawBody,
    plain: isPlain(route, app, chain, parts, resolvers),
    validates:
      route.contract?.request?.prepare !== undefined ||
      (parts !== undefined && Object.keys(parts).length > 0),
  };
}

/**
 * A route that needs none of the pipeline phases beyond body read → handler →
 * shape. Computed once at boot so dispatch can branch on one boolean.
 */
function isPlain(
  route: RouteDefinition,
  app: AppContext,
  chain: readonly Middleware[],
  parts: InputParts | undefined,
  resolvers: Array<[string, unknown]> | undefined
): boolean {
  // Route rules (inline or config-matched) need the full pipeline pre-pass.
  if (Object.keys(perRouteRules(route)).length > 0) return false;
  if (Object.keys(compiledRulesFor(app.config).config).length > 0) return false;
  if (route.method === "WS" || chain.length > 0) return false;
  if (parts !== undefined && Object.keys(parts).length > 0) return false;
  if (route.contract?.request?.prepare !== undefined) return false;
  if (route.contract?.request?.authorize !== undefined) return false;
  if (route.contract?.response?.transform !== undefined) return false;
  if (route.contract?.response?.status !== undefined) return false;
  if (route.permission !== undefined) return false;
  if (route.beforeHandle.length > 0 || route.afterHandle.length > 0)
    return false;
  if (
    (resolvers !== undefined && resolvers.length > 0) ||
    route.bind !== undefined
  ) {
    return false;
  }
  if (route.output !== undefined) return false;
  // Empty bags are the createAppContext default; only real entries need the
  // per-request merge.
  return isEmpty(app.state) && isEmpty(app.decorate);
}

function isEmpty(bag: Record<string, unknown> | undefined): boolean {
  return bag === undefined || Object.keys(bag).length === 0;
}

/** `prepare` overrides then the declared Standard Schema sections. */
async function validateRequest(
  route: CompiledRoute,
  request: Request,
  params: Record<string, string>,
  query: QueryValues,
  body: unknown
): Promise<HttpInput> {
  const prepare = route.prepare;
  const overrides =
    prepare === undefined
      ? undefined
      : definedOverrides(
          await prepare(rawInputOf({ request, params, query, body }))
        );
  return (await validateInput(
    { request, params, query, body },
    route.definition,
    overrides,
    route.parts
  )) as HttpInput;
}

/** Contract authorization and route permission enforcement. */
async function authorize(
  route: CompiledRoute,
  ctx: HttpContext
): Promise<void> {
  if (route.authorize !== undefined && (await route.authorize(ctx)) !== true) {
    throw new KwivaError("FORBIDDEN", "Forbidden");
  }
  if (
    route.permission !== undefined &&
    route.app.permissions !== undefined &&
    (await route.app.permissions.can(ctx, route.permission)) !== true
  ) {
    throw new KwivaError("FORBIDDEN", "Forbidden");
  }
}

/** Hooks + resolvers inside the auth scope middleware established. */
async function runDownstream(
  route: CompiledRoute,
  ctx: HttpContext
): Promise<Response | void> {
  const downstream = async (): Promise<Response | void> => {
    for (const hook of route.hooks) {
      const result = await hook(ctx);
      if (result instanceof Response) return result;
    }
    if (route.resolvers !== undefined && route.resolvers.length > 0) {
      await applyResolvers(ctx, route.resolvers);
    }
  };
  const scope = authScopeOf(ctx);
  return scope === undefined ? downstream() : runWithAuth(scope, downstream);
}

/** Contract transform + output validation + status + staged headers. */
async function shape(
  route: CompiledRoute,
  ctx: HttpContext,
  result: unknown
): Promise<Response> {
  if (result instanceof Response) return applyHeaders(ctx, result);
  if (isAsyncIterable(result)) return applyHeaders(ctx, toSSEResponse(result));
  const response = route.definition.contract?.response;
  let value = result;
  if (response?.transform !== undefined)
    value = await response.transform(value);
  if (route.definition.output !== undefined) {
    const validated = await validateOutput(route.definition.output, value);
    if (!validated.ok) {
      throw new KwivaError("INTERNAL", "Route output failed validation");
    }
    value = validated.value;
  }
  if (response?.status !== undefined) {
    if (response.status === 204) {
      return applyHeaders(ctx, new Response(null, { status: 204 }));
    }
    return applyHeaders(
      ctx,
      Response.json(value === undefined ? null : value, {
        status: response.status,
      })
    );
  }
  return applyHeaders(ctx, toResponse(value));
}

/** Handler pass: run, shape, expose the final response, then after hooks. */
async function runHandler(
  route: CompiledRoute,
  ctx: HttpContext
): Promise<Response> {
  const scope = authScopeOf(ctx);
  const run = async (): Promise<Response> => {
    const handler = route.definition.handler;
    const result = handler === undefined ? undefined : handler(ctx);
    const value = isThenable(result) ? await result : result;
    const response =
      value instanceof Response
        ? applyHeaders(ctx, value)
        : await shape(route, ctx, value);
    ctx.response = response;
    for (const hook of route.after) await hook(ctx);
    return response;
  };
  return runWithAfterResponse(() =>
    scope === undefined ? run() : runWithAuth(scope, run)
  );
}

/** Middleware → bindings → authorize → hooks → (upgrade | handler). */
async function execute(
  route: CompiledRoute,
  ctx: HttpContext,
  options: DispatchOptions
): Promise<Response | undefined> {
  if (route.chain.length > 0) {
    const shortCircuit = await runChain(route.chain, ctx);
    if (shortCircuit !== null) return applyHeaders(ctx, shortCircuit);
  }
  if (route.definition.bind !== undefined) {
    await resolveBindings(route.definition, ctx);
  }
  if (
    route.authorize !== undefined ||
    (route.permission !== undefined && route.app.permissions !== undefined)
  ) {
    await authorize(route, ctx);
  }
  if (
    route.hooks.length > 0 ||
    (route.resolvers !== undefined && route.resolvers.length > 0)
  ) {
    const done = await runDownstream(route, ctx);
    if (done instanceof Response) return applyHeaders(ctx, done);
  }
  if (route.method === "WS") {
    if (options.onUpgrade === undefined) {
      throw new KwivaError(
        "BAD_REQUEST",
        "WebSocket upgrade requires a listening server"
      );
    }
    return options.onUpgrade(ctx);
  }
  const cacheRule = cacheRuleOf(routeRulesFor(ctx));
  if (cacheRule === undefined || cacheRule === false) {
    return runHandler(route, ctx);
  }
  return cachedHandler(() => runHandler(route, ctx), cacheRule)(ctx);
}

/**
 * Execute one matched route. The single error boundary lives here: any phase
 * throw becomes the error contract (a thrown Response passes through).
 * Plain routes return straight from the compact path with no extra async
 * wrapper.
 */
export function dispatch(
  route: CompiledRoute,
  request: Request,
  params: Record<string, string>,
  search: string,
  options: DispatchOptions = {}
): Promise<Response | undefined> {
  if (route.plain)
    return dispatchPlain(route, request, params, search, options);
  return dispatchFull(route, request, params, search, options);
}

async function dispatchFull(
  route: CompiledRoute,
  request: Request,
  params: Record<string, string>,
  search: string,
  options: DispatchOptions
): Promise<Response | undefined> {
  let ctx: HttpContext | undefined;
  try {
    const query = queryOf(search);
    // Opt-in raw capture clones before the body is read; the original parses.
    const rawBody =
      route.captureRawBody === undefined || route.method === "WS"
        ? undefined
        : await captureRawBody(request, route.captureRawBody.maxBytes);
    const body =
      route.method === "WS" || request.body === null
        ? undefined
        : await readBody(request);
    const input = route.validates
      ? await validateRequest(route, request, params, query, body)
      : {
          params: paramsOf(params),
          query,
          body: body === undefined ? null : body,
        };
    ctx = createHttpContext({
      request,
      app: route.app,
      params,
      query,
      body,
      input,
      server: options.server,
      ...(rawBody === undefined ? {} : { rawBody }),
    });
    if (route.state !== undefined) Object.assign(ctx.store, route.state);
    if (route.decorate !== undefined) Object.assign(ctx, route.decorate);
    const active = ctx;
    return await provideConfig(route.app.config, () =>
      runWithRequest(request, () =>
        runWithContext(route.app, async () => {
          const rules = resolveRouteRules(route.app, route.definition, request);
          attachRouteRules(active, rules);
          const ruleResponse = await applyRouteRulePrePass(active, rules);
          if (ruleResponse !== undefined)
            return applyHeaders(active, ruleResponse);
          return execute(route, active, options);
        })
      )
    );
  } catch (thrown) {
    if (thrown instanceof Response) return thrown;
    const requestId =
      request.headers.get("x-request-id") ??
      (thrown as { requestId?: string }).requestId;
    return errorResponse(thrown, ctx, requestId ?? undefined);
  }
}
