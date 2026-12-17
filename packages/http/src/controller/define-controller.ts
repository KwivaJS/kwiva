// defineController — the unified route factory (ADR-0007).
//
// Const name IS the identity (no string name); route ids bind at mount time
// (`bindRouteIds`), the same pattern as models (`bindName`). The builder
// collects `RouteDefinition`s; compilation into the engine happens in `pipeline/`.

import type { HttpContext } from "../pipeline/context";
import type { Middleware } from "../middleware/define-middleware";
import type { CorsOptions } from "../middleware/cors";
import type { CacheRule } from "../server/http-cache";
import type { Contract, ContractRouteOptions } from "./define-contract";
import { deriveRouteId } from "./route-ids";
import { emptyScope, makeBuilder } from "./builder";

export type HttpMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE" | "QUERY";

/** Minimal Standard Schema surface (engine-neutral, no validator import). */
export interface StandardSchema {
  readonly "~standard": {
    readonly version: 1;
    readonly vendor: string;
    validate(value: unknown): unknown;
  };
}

export type RouteHandler = (ctx: HttpContext) => unknown;

/** A model reachable for route model binding (structural: anything with `find`). */
export interface ModelFinder {
  find(id: string): Promise<unknown>;
}

export interface RouteOptions {
  input?: StandardSchema;
  output?: StandardSchema;
  /** Typed request/response contract (populates `input`/`output`). */
  contract?: Contract;
  middleware?: Array<Middleware | string>;
  /** Route model binding: param name → model (`find` is called with the param). */
  bind?: Record<string, ModelFinder>;
  /** Named route (used for URL generation); defaults to the derived id. */
  name?: string;
  handler?: RouteHandler;
  summary?: string;
  description?: string;
  tags?: string[];
  deprecated?: boolean;
  openAPI?: Record<string, unknown>;
  /** Ability checked by the installed permission checker before the handler. */
  permission?: string;
  // ---- Inline route-rule overrides ---------------------------------------
  // Precedence (low → high): `src/config/routes.ts` pattern rules (least to
  // most specific) → these per-route values → `false` resets an inherited
  // key. `headers` and `cache` objects merge key by key; the other fields
  // replace the rule value wholesale. See `server/route-rules/`.
  /** Extra response headers (merged over the matching rule's headers). */
  headers?: Record<string, string>;
  /** Response cache for this route; `false` disables an inherited cache. */
  cache?: CacheRule | number | false;
  /** Proxy this route to an upstream URL (replaces the matching rule). */
  proxy?: string;
  /** CORS for this route (`true` = permissive defaults, `false` = off). */
  cors?: boolean | CorsOptions;
  /** Redirect this route instead of running it (`302` by default). */
  redirect?: string | { to: string; status?: number };
}

export interface WsOptions {
  input?: StandardSchema;
  middleware?: Middleware[];
  handler: (
    ctx: HttpContext
  ) => AsyncGenerator<unknown, unknown | (() => void | Promise<void>)>;
}

export interface RouteDefinition {
  method: HttpMethod | "WS";
  /** Path relative to the controller prefix (`/:id`, `/`, …). */
  path: string;
  /** Full path (prefix + path), set at collection time. */
  fullPath: string;
  /** Route id (`ControllerName.verb`), bound at mount time. */
  routeId?: string;
  /** Explicit name (overrides the derived route id for URL generation). */
  name?: string;
  /** Group name prefix (`admin` → `admin.<derived-or-explicit>`). */
  namePrefix?: string;
  /** Route model binding (resolved before hooks/handler). */
  bind?: Record<string, ModelFinder>;
  input?: StandardSchema;
  output?: StandardSchema;
  /** Typed request/response contract (hooks + status live here). */
  contract?: Contract;
  middleware: Array<Middleware | string>;
  beforeHandle: Array<(ctx: HttpContext) => unknown>;
  afterHandle: Array<(ctx: HttpContext) => unknown>;
  handler?: RouteHandler;
  ws?: WsOptions["handler"];
  summary?: string;
  description?: string;
  tags?: string[];
  deprecated?: boolean;
  openAPI?: Record<string, unknown>;
  /** Permission namespace (recorded for M5 enforcement). */
  permission?: string;
  /** Inline route-rule overrides (see `RouteOptions`). */
  headers?: Record<string, string>;
  cache?: CacheRule | number | false;
  proxy?: string;
  cors?: boolean | CorsOptions;
  redirect?: string | { to: string; status?: number };
  /** Expanded macro options (kept for introspection). */
  macros?: Record<string, unknown>;
}

export interface GuardOptions {
  middleware?: Middleware[];
  beforeHandle?:
    Array<(ctx: HttpContext) => unknown> | ((ctx: HttpContext) => unknown);
  afterHandle?:
    Array<(ctx: HttpContext) => unknown> | ((ctx: HttpContext) => unknown);
  schemas?: { input?: StandardSchema; output?: StandardSchema };
}

/** A group of middleware addressable by name (route/controller refs). */
export interface MiddlewareGroupOptions {
  prefix?: string;
  name?: string;
  middleware?: Array<Middleware | string>;
  beforeHandle?:
    Array<(ctx: HttpContext) => unknown> | ((ctx: HttpContext) => unknown);
  afterHandle?:
    Array<(ctx: HttpContext) => unknown> | ((ctx: HttpContext) => unknown);
  schemas?: { input?: StandardSchema; output?: StandardSchema };
  bind?: Record<string, ModelFinder>;
}

export interface ControllerOptions {
  prefix?: string;
  /** Middleware refs: concrete middleware or a name from `middlewareGroups`. */
  middleware?: Array<Middleware | string>;
  /** Named middleware groups referenced by string from `middleware`. */
  middlewareGroups?: Record<string, Middleware[]>;
  routes: (api: ControllerBuilder) => void;
}

export interface Controller {
  prefix: string;
  middleware: Array<Middleware | string>;
  routes: RouteDefinition[];
}

export interface ControllerBuilder {
  get(
    path: string,
    handler: RouteHandler,
    macros?: Record<string, unknown>
  ): RouteDefinition;
  get<P extends string, C extends Contract>(
    path: P,
    options: ContractRouteOptions<C, P>,
    macros?: Record<string, unknown>
  ): RouteDefinition;
  get(
    path: string,
    options: RouteOptions & { handler: RouteHandler },
    macros?: Record<string, unknown>
  ): RouteDefinition;
  post(
    path: string,
    handler: RouteHandler,
    macros?: Record<string, unknown>
  ): RouteDefinition;
  post<P extends string, C extends Contract>(
    path: P,
    options: ContractRouteOptions<C, P>,
    macros?: Record<string, unknown>
  ): RouteDefinition;
  post(
    path: string,
    options: RouteOptions & { handler: RouteHandler },
    macros?: Record<string, unknown>
  ): RouteDefinition;
  put(
    path: string,
    handler: RouteHandler,
    macros?: Record<string, unknown>
  ): RouteDefinition;
  put<P extends string, C extends Contract>(
    path: P,
    options: ContractRouteOptions<C, P>,
    macros?: Record<string, unknown>
  ): RouteDefinition;
  put(
    path: string,
    options: RouteOptions & { handler: RouteHandler },
    macros?: Record<string, unknown>
  ): RouteDefinition;
  patch(
    path: string,
    handler: RouteHandler,
    macros?: Record<string, unknown>
  ): RouteDefinition;
  patch<P extends string, C extends Contract>(
    path: P,
    options: ContractRouteOptions<C, P>,
    macros?: Record<string, unknown>
  ): RouteDefinition;
  patch(
    path: string,
    options: RouteOptions & { handler: RouteHandler },
    macros?: Record<string, unknown>
  ): RouteDefinition;
  delete(
    path: string,
    handler: RouteHandler,
    macros?: Record<string, unknown>
  ): RouteDefinition;
  delete<P extends string, C extends Contract>(
    path: P,
    options: ContractRouteOptions<C, P>,
    macros?: Record<string, unknown>
  ): RouteDefinition;
  delete(
    path: string,
    options: RouteOptions & { handler: RouteHandler },
    macros?: Record<string, unknown>
  ): RouteDefinition;
  query(
    path: string,
    handler: RouteHandler,
    macros?: Record<string, unknown>
  ): RouteDefinition;
  query<P extends string, C extends Contract>(
    path: P,
    options: ContractRouteOptions<C, P>,
    macros?: Record<string, unknown>
  ): RouteDefinition;
  query(
    path: string,
    options: RouteOptions & { handler: RouteHandler },
    macros?: Record<string, unknown>
  ): RouteDefinition;
  ws(
    path: string,
    options: WsOptions,
    macros?: Record<string, unknown>
  ): RouteDefinition;
  guard(options: GuardOptions, setup: (g: ControllerBuilder) => void): void;
  /** Nested group: optional path prefix, name prefix, middleware + bindings. */
  group(
    options: MiddlewareGroupOptions,
    setup: (g: ControllerBuilder) => void
  ): void;
}

/** Accumulated guard scope (middleware/hooks/schemas merge inward). */
export interface GuardScope {
  middleware: Array<Middleware | string>;
  beforeHandle: Array<(ctx: HttpContext) => unknown>;
  afterHandle: Array<(ctx: HttpContext) => unknown>;
  input?: StandardSchema;
  output?: StandardSchema;
  /** Accumulated group name prefix (`api.group({ name: "admin" })`). */
  name?: string;
  /** Accumulated route model bindings (inner groups/routes win). */
  bind: Record<string, ModelFinder>;
}

/**
 * Route `detail` metadata (docs-only — carries no runtime schema, so the
 * engine never validates from it; the pipeline stays authoritative).
 * The `openAPI` escape hatch spreads last and wins over derived fields.
 */
export function routeDetail(route: RouteDefinition): Record<string, unknown> {
  return {
    ...(route.routeId !== undefined ? { operationId: route.routeId } : {}),
    ...(route.summary !== undefined ? { summary: route.summary } : {}),
    ...(route.description !== undefined
      ? { description: route.description }
      : {}),
    ...(route.tags !== undefined ? { tags: route.tags } : {}),
    ...(route.deprecated === true ? { deprecated: true } : {}),
    ...route.openAPI,
  };
}

/**
 * Define a controller. The const name IS the identity (route ids bind it at
 * mount time); const names must end with `Controller`.
 */
export function defineController(options: ControllerOptions): Controller {
  const prefix = options.prefix ?? "";
  const collected: RouteDefinition[] = [];
  // Controller-level middleware seeds the outer scope for every route.
  // Controller-declared groups expand here; remaining name refs resolve at
  // boot against the app-level `middlewareGroups`.
  const middleware = seedMiddleware(
    options.middleware,
    options.middlewareGroups
  );
  const outer: GuardScope = { ...emptyScope(), middleware };
  const api = makeBuilder(prefix, outer, (r) => collected.push(r));
  options.routes(api);
  return { prefix, middleware, routes: collected };
}

/** Expand groups declared on the controller; leave app-level refs untouched. */
function seedMiddleware(
  refs: Array<Middleware | string> | undefined,
  groups: Record<string, Middleware[]> | undefined
): Array<Middleware | string> {
  const out: Array<Middleware | string> = [];
  for (const ref of refs ?? []) {
    if (typeof ref !== "string") {
      out.push(ref);
      continue;
    }
    const group = groups?.[ref];
    if (group === undefined) out.push(ref);
    else out.push(...group);
  }
  return out;
}

export { resolveMiddlewareRefs } from "../shared/middleware-refs";

/**
 * Bind route ids (`ControllerName.verb`). Pure (no engine); mounting onto
 * the HTTP kernel happens in `pipeline/` + `server/`. Throws on duplicates.
 */
export function bindRouteIds(
  name: string,
  controller: Controller
): RouteDefinition[] {
  const seen = new Set<string>();
  for (const route of controller.routes) {
    const derived = deriveRouteId(
      name,
      route.method === "WS" ? "ws" : route.method.toLowerCase(),
      route.path
    );
    const local = route.name ?? derived;
    const id =
      route.namePrefix === undefined ? local : `${route.namePrefix}.${local}`;
    if (seen.has(id))
      throw new Error(`duplicate route id "${id}" in controller "${name}"`);
    seen.add(id);
    route.routeId = id;
  }
  return controller.routes;
}
