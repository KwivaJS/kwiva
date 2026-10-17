// Lifecycle — Kwiva phases mapped onto Elysia hooks (11-server.md).
//
// Mapping: one per-route Elysia `beforeHandle` runs our pipeline — build the
// Kwiva ctx, validate input parts (valibot/zod as Standard Schema), run the
// middleware pre-pass, then `route.beforeHandle` hooks. The registered
// Elysia handler reuses the stashed ctx, runs the user handler, validates
// the output, and serializes. `onError` maps everything (incl. Elysia's own
// errors) to the error contract; `onStop` flushes.

import { Elysia } from "elysia";

import {
  authScopeOf,
  KwivaError,
  runWithAuth,
  type AppContext,
} from "@kwiva/core";
import { issuesToFields, toErrorResponse } from "./error-map";
import type { MacroExpansion, MacroHooks } from "../controller/macros";
import {
  routeDetail,
  type RouteDefinition,
} from "../controller/define-controller";
import type { ContractRawInput } from "../controller/define-contract";
import type { Middleware } from "../middleware/define-middleware";
import {
  buildCtx,
  headersRecord,
  parseCookies,
  type HttpContext,
} from "./context";
import { toSSEResponse } from "../stream";

const KWIVA = Symbol.for("kwiva.ctx");

function getKwiva(elysiaCtx: object): HttpContext {
  const existing = (elysiaCtx as Record<symbol, unknown>)[KWIVA] as
    HttpContext | undefined;
  if (existing === undefined)
    throw new Error("Kwiva context not initialized for this request");
  return existing;
}

function stashKwiva(elysiaCtx: object, ctx: HttpContext): void {
  (elysiaCtx as Record<symbol, unknown>)[KWIVA] = ctx;
}

export { KWIVA };

/** Split an input contract into per-part schemas (valibot/zod objects). */
export function splitInput(input: unknown): {
  body?: unknown;
  query?: unknown;
  params?: unknown;
  headers?: unknown;
  cookie?: unknown;
} {
  if (typeof input !== "object" || input === null) {
    throw new Error(
      "route input must be an object schema with body/query/params/headers/cookie sections"
    );
  }
  const record = input as Record<string, unknown>;
  // Valibot: `.entries`; Zod: `.shape` (getter or object).
  const entries =
    (record["entries"] as Record<string, unknown> | undefined) ??
    (typeof record["shape"] === "function"
      ? ((record as { shape(): unknown }).shape() as Record<string, unknown>)
      : (record["shape"] as Record<string, unknown> | undefined));
  if (entries === undefined || typeof entries !== "object") {
    throw new Error(
      "route input must be an object schema with body/query/params/headers/cookie sections"
    );
  }
  const parts: Record<string, unknown> = {};
  for (const key of ["body", "query", "params", "headers", "cookie"]) {
    if (entries[key] !== undefined) parts[key] = entries[key];
  }
  return parts;
}

interface PartResult {
  params: Record<string, string>;
  query: Record<string, unknown>;
  body: unknown;
  headers?: Record<string, string | undefined>;
  cookies?: Record<string, string>;
}

function headersOf(
  request: Request | undefined
): Record<string, string | undefined> {
  if (request === undefined) return {};
  return headersRecord(request.headers);
}

function cookiesOf(request: Request | undefined): Record<string, string> {
  if (request === undefined) return {};
  return parseCookies(request.headers.get("cookie"));
}

/** Validate each declared part; returns parsed values (throws VALIDATION). */
export function validateInput(
  context: ElysiaContextSource,
  route: RouteDefinition,
  overrides?: Partial<ContractRawInput>
): PartResult {
  const parts = route.input === undefined ? undefined : splitInput(route.input);
  const rawBody = overrides?.body ?? context.body;
  const rawQuery = (overrides?.query ?? context.query) as Record<
    string,
    unknown
  >;
  let body = rawBody;
  let query = rawQuery;
  let params = overrides?.params ?? paramsOf(context.params);
  let headers: Record<string, string | undefined> | undefined;
  let cookies: Record<string, string> | undefined;
  if (parts !== undefined) {
    if (parts.body !== undefined) body = parsePart("body", parts.body, rawBody);
    if (parts.query !== undefined)
      query = parsePart("query", parts.query, rawQuery) as Record<
        string,
        unknown
      >;
    if (parts.params !== undefined)
      params = parsePart("params", parts.params, params) as Record<
        string,
        string
      >;
    if (parts.headers !== undefined)
      headers = parsePart(
        "headers",
        parts.headers,
        overrides?.headers ?? headersOf(context.request)
      ) as Record<string, string | undefined>;
    if (parts.cookie !== undefined)
      cookies = parsePart(
        "cookie",
        parts.cookie,
        overrides?.cookies ?? cookiesOf(context.request)
      ) as Record<string, string>;
  }
  return {
    params,
    query,
    body: body === undefined ? null : body,
    ...(headers !== undefined ? { headers } : {}),
    ...(cookies !== undefined ? { cookies } : {}),
  };
}

/** Raw request parts handed to a contract `prepare` hook. */
function rawInputOf(source: {
  request?: Request;
  params?: Record<string, string | undefined>;
  query?: Record<string, unknown>;
  body?: unknown;
}): ContractRawInput {
  return {
    params: paramsOf(source.params),
    query: (source.query ?? {}) as Record<string, unknown>,
    body: source.body,
    headers: headersOf(source.request),
    cookies: cookiesOf(source.request),
  };
}

/** Merge a `prepare` result over raw input (defined values win). */
function definedOverrides(
  prepared: Partial<ContractRawInput> | void
): Partial<ContractRawInput> | undefined {
  if (prepared === undefined) return undefined;
  const out: Partial<ContractRawInput> = {};
  if (prepared.params !== undefined) out.params = prepared.params;
  if (prepared.query !== undefined) out.query = prepared.query;
  if (prepared.body !== undefined) out.body = prepared.body;
  if (prepared.headers !== undefined) out.headers = prepared.headers;
  if (prepared.cookies !== undefined) out.cookies = prepared.cookies;
  return out;
}

/** Validate one part against a Standard Schema; throws VALIDATION on issues. */
export function parsePart(
  part: string,
  schema: unknown,
  value: unknown
): unknown {
  const standard = (
    schema as { "~standard"?: { validate(v: unknown): unknown } }
  )["~standard"];
  if (standard === undefined || typeof standard.validate !== "function") {
    throw new Error(
      `route "input.${part}" is not a Standard Schema (valibot/zod)`
    );
  }
  const result = standard.validate(value) as
    | { value: unknown }
    | { issues: Array<{ message: string; path?: unknown[] }> };
  if ("issues" in result) {
    throw new KwivaError("VALIDATION", `Invalid ${part}`, {
      fields: issuesToFields(result.issues as never),
    });
  }
  return (result as { value: unknown }).value;
}

export interface ElysiaContextSource {
  request?: Request;
  params?: Record<string, string | undefined>;
  query?: Record<string, unknown>;
  body?: unknown;
  store?: Record<string, unknown>;
}

function paramsOf(
  params: Record<string, string | undefined> | undefined
): Record<string, string> {
  const out: Record<string, string> = {};
  if (params === undefined || params === null) return out;
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined) out[key] = value;
  }
  return out;
}

function sourceOf(
  elysiaCtx: object
): Required<
  Pick<ElysiaContextSource, "request" | "params" | "query" | "body" | "store">
> {
  const raw = elysiaCtx as unknown as Partial<ElysiaContextSource>;
  return {
    request: raw.request ?? new Request("http://localhost"),
    params: raw.params ?? {},
    query: raw.query ?? {},
    body: raw.body,
    store: raw.store ?? {},
  };
}

/** Parse the raw JSON body when Elysia hasn't (no declared body schema). */
async function resolveBody(source: {
  request: Request;
  body: unknown;
}): Promise<unknown> {
  if (source.body !== undefined) return source.body;
  const contentType = source.request.headers.get("content-type") ?? "";
  if (!contentType.includes("application/json")) return undefined;
  try {
    return await source.request.json();
  } catch {
    return undefined;
  }
}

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
    if (result instanceof Response) return result;
    if (!continued) {
      // Middleware never called `next()`: pipeline halts without a response.
      return null;
    }
  }
  return null;
}

export const CONTINUE = Symbol.for("kwiva.continue");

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
    const shortCircuit = await runMiddleware(route.middleware, kwiva);
    if (shortCircuit !== null) return shortCircuit;
    // Contract authorization: after middleware established the auth context,
    // before route hooks, resolvers, and the handler.
    const authorize = route.contract?.request?.authorize;
    if (authorize !== undefined) {
      const allowed = await authorize(kwiva);
      if (allowed !== true) throw new KwivaError("FORBIDDEN", "Forbidden");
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
}

/** Wrap a route handler: reuse ctx, run handler, validate output, serialize. */
function wrapHandler(
  route: RouteDefinition,
  app: AppContext,
  _resolvers: Array<[string, unknown]> | undefined
): (elysiaCtx: object) => Promise<unknown> {
  void _resolvers;
  return async (elysiaCtx: object) => {
    const source = sourceOf(elysiaCtx);
    const kwiva = getKwiva(elysiaCtx);
    void source;
    // Re-enter the stashed auth scope around the handler (ambient checks).
    const scope = authScopeOf(kwiva);
    const result =
      scope === undefined
        ? await route.handler?.(kwiva)
        : await runWithAuth(scope, () => route.handler?.(kwiva));
    if (result instanceof Response) return result;
    // Async iterables stream as SSE by default (output schemas don't apply).
    if (
      result !== null &&
      (typeof result === "object" || typeof result === "function") &&
      typeof (result as AsyncIterable<unknown>)[Symbol.asyncIterator] ===
        "function"
    ) {
      return toSSEResponse(result as AsyncIterable<unknown>);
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
      if (response.status === 204) return new Response(null, { status: 204 });
      return Response.json(value === undefined ? null : value, {
        status: response.status,
      });
    }
    return value === undefined ? null : value;
  };
}

/** Compile route-level afterHandle hooks to one Elysia afterHandle. */
export function compileAfterHandle(
  route: RouteDefinition
): (elysiaCtx: object) => Promise<void> {
  return async (elysiaCtx: object) => {
    const kwiva = getKwiva(elysiaCtx);
    for (const fn of route.afterHandle) {
      await fn(kwiva);
    }
  };
}

async function validateOutput(
  schema: unknown,
  value: unknown
): Promise<{ ok: true; value: unknown } | { ok: false; issues: unknown[] }> {
  const standard = (
    schema as { "~standard"?: { validate(v: unknown): unknown } }
  )["~standard"];
  if (standard === undefined || typeof standard.validate !== "function") {
    if ((schema as { parse?: unknown }).parse !== undefined) {
      // Zod object without ~standard; drive via .safeParse through the same shape.
      const parsed = (
        schema as {
          safeParse(v: unknown): {
            success: boolean;
            data?: unknown;
            error?: { issues: unknown[] };
          };
        }
      ).safeParse(value);
      if (!parsed.success)
        return { ok: false, issues: parsed.error?.issues ?? [] };
      return { ok: true, value: parsed.data };
    }
    throw new Error("route contract is not a Standard Schema (valibot/zod)");
  }
  const result = (await standard.validate(value)) as
    { value: unknown } | { issues: unknown[] };
  if ("issues" in result) return { ok: false, issues: result.issues };
  return { ok: true, value: (result as { value: unknown }).value };
}

export interface PipelineMacros {
  fromExpansion(expansion: MacroHooks): void;
}

/** Register global pipeline hooks (error contract + shutdown). */
export function registerPipeline(app: Elysia): void {
  app.onError(({ error, request }) => {
    const requestId =
      request.headers.get("x-request-id") ??
      (error as { requestId?: string }).requestId;
    // Elysia's own 404s carry status 404 — map to the contract shape.
    if ((error as { status?: number }).status === 404) {
      return toErrorResponse(
        new KwivaError("NOT_FOUND", "Not found"),
        requestId ?? undefined
      );
    }
    return toErrorResponse(error, requestId ?? undefined);
  });
  app.onStop(() => {
    // Flush request logs / release request-scoped resources (M5 sessions).
  });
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
  void appCtx;
  for (const route of routes) {
    if (route.method === "WS") continue; // mounted by websocket/ (M3 3.5)
    const method = route.method.toLowerCase() as
      "get" | "post" | "put" | "patch" | "delete";
    const methodFn = (app as unknown as Record<string, unknown>)[method];
    if (typeof methodFn !== "function")
      throw new Error(`unsupported method: ${route.method}`);
    (methodFn as (path: string, opts: unknown, handler: unknown) => void).call(
      app,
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

export type { MacroExpansion };
