// defineController — the unified route factory (ADR-0007).
//
// Const name IS the identity (no string name); route ids bind at mount time
// (`bindRouteIds`), the same pattern as models (`registerModel`). The builder
// collects `RouteDefinition`s; Elysia compilation happens in `pipeline/`.

import type { HttpContext } from "../pipeline/context";
import type { Middleware } from "../middleware/define-middleware";
import type { Contract, ContractRouteOptions } from "./define-contract";
import { deriveRouteId } from "./route-ids";

export type HttpMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

/** Minimal Standard Schema surface (engine-neutral, no validator import). */
export interface StandardSchema {
  readonly "~standard": {
    readonly version: 1;
    readonly vendor: string;
    validate(value: unknown): unknown;
  };
}

export type RouteHandler = (ctx: HttpContext) => unknown;

export interface RouteOptions {
  input?: StandardSchema;
  output?: StandardSchema;
  /** Typed request/response contract (populates `input`/`output`). */
  contract?: Contract;
  middleware?: Middleware[];
  handler?: RouteHandler;
  summary?: string;
  description?: string;
  tags?: string[];
  deprecated?: boolean;
  openAPI?: Record<string, unknown>;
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
  input?: StandardSchema;
  output?: StandardSchema;
  /** Typed request/response contract (hooks + status live here). */
  contract?: Contract;
  middleware: Middleware[];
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

export interface ControllerOptions {
  prefix?: string;
  middleware?: Middleware[];
  routes: (api: ControllerBuilder) => void;
}

export interface Controller {
  prefix: string;
  middleware: Middleware[];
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
  ws(
    path: string,
    options: WsOptions,
    macros?: Record<string, unknown>
  ): RouteDefinition;
  guard(options: GuardOptions, setup: (g: ControllerBuilder) => void): void;
}

/** Accumulated guard scope (middleware/hooks/schemas merge inward). */
export interface GuardScope {
  middleware: Middleware[];
  beforeHandle: Array<(ctx: HttpContext) => unknown>;
  afterHandle: Array<(ctx: HttpContext) => unknown>;
  input?: StandardSchema;
  output?: StandardSchema;
}

const emptyScope = (): GuardScope => ({
  middleware: [],
  beforeHandle: [],
  afterHandle: [],
});

function toArray<T>(value: T | T[]): T[] {
  return Array.isArray(value) ? value : [value];
}

function mergeScope(outer: GuardScope, inner: GuardOptions): GuardScope {
  return {
    middleware: [...outer.middleware, ...(inner.middleware ?? [])],
    beforeHandle: [
      ...outer.beforeHandle,
      ...(inner.beforeHandle ? toArray(inner.beforeHandle) : []),
    ],
    afterHandle: [
      ...outer.afterHandle,
      ...(inner.afterHandle ? toArray(inner.afterHandle) : []),
    ],
    input: inner.schemas?.input ?? outer.input,
    output: inner.schemas?.output ?? outer.output,
  };
}

export type MacroExpansion = {
  middleware: Middleware[];
  beforeHandle: Array<(ctx: HttpContext) => unknown>;
  afterHandle: Array<(ctx: HttpContext) => unknown>;
};

/**
 * Elysia `detail` metadata for a route (docs-only — carries no runtime
 * schema, so Elysia never validates; the pipeline stays authoritative).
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

function makeBuilder(
  prefix: string,
  scope: GuardScope,
  collect: (route: RouteDefinition) => void
): ControllerBuilder {
  const fullPath = (path: string): string => {
    const cleanPrefix =
      prefix.endsWith("/") && prefix !== "/" ? prefix.slice(0, -1) : prefix;
    if (path === "/") return cleanPrefix === "" ? "/" : cleanPrefix;
    return `${cleanPrefix}${path.startsWith("/") ? path : `/${path}`}`;
  };
  const register = (
    method: RouteDefinition["method"],
    path: string,
    handlerOrOptions:
      | RouteHandler
      | (RouteOptions & { handler: RouteHandler })
      | ContractRouteOptions<Contract, string>
      | WsOptions,
    macros?: Record<string, unknown>
  ): RouteDefinition => {
    const isWs = method === "WS";
    const opts = (
      typeof handlerOrOptions === "function"
        ? { handler: handlerOrOptions }
        : handlerOrOptions
    ) as RouteOptions & Partial<WsOptions>;
    const route: RouteDefinition = {
      method,
      path,
      fullPath: fullPath(path),
      input: opts.contract?.input ?? opts.input ?? scope.input,
      output: opts.contract?.output ?? opts.output ?? scope.output,
      contract: isWs ? undefined : opts.contract,
      middleware: [
        ...scope.middleware,
        ...((opts as RouteOptions).middleware ?? []),
      ],
      beforeHandle: [...scope.beforeHandle],
      afterHandle: [...scope.afterHandle],
      handler: (opts as RouteOptions).handler,
      ws: isWs ? (opts as WsOptions).handler : undefined,
      summary: (opts as RouteOptions).summary,
      description: (opts as RouteOptions).description,
      tags: (opts as RouteOptions).tags,
      deprecated: (opts as RouteOptions).deprecated,
      openAPI: (opts as RouteOptions).openAPI,
      macros,
    };
    collect(route);
    return route;
  };
  type BuilderHandlerOrOptions =
    | RouteHandler
    | (RouteOptions & { handler: RouteHandler })
    | ContractRouteOptions<Contract, string>
    | WsOptions;
  const builder: ControllerBuilder = {
    get: (
      path: string,
      handlerOrOptions: BuilderHandlerOrOptions,
      macros?: Record<string, unknown>
    ) => register("GET", path, handlerOrOptions as never, macros),
    post: (
      path: string,
      handlerOrOptions: BuilderHandlerOrOptions,
      macros?: Record<string, unknown>
    ) => register("POST", path, handlerOrOptions as never, macros),
    put: (
      path: string,
      handlerOrOptions: BuilderHandlerOrOptions,
      macros?: Record<string, unknown>
    ) => register("PUT", path, handlerOrOptions as never, macros),
    patch: (
      path: string,
      handlerOrOptions: BuilderHandlerOrOptions,
      macros?: Record<string, unknown>
    ) => register("PATCH", path, handlerOrOptions as never, macros),
    delete: (
      path: string,
      handlerOrOptions: BuilderHandlerOrOptions,
      macros?: Record<string, unknown>
    ) => register("DELETE", path, handlerOrOptions as never, macros),
    ws: (path, options, macros) => register("WS", path, options, macros),
    guard: (options, setup) => {
      setup(makeBuilder(prefix, mergeScope(scope, options), collect));
    },
  };
  return builder;
}

/**
 * Define a controller. The const name IS the identity (route ids bind it at
 * mount time); const names must end with `Controller`.
 */
export function defineController(options: ControllerOptions): Controller {
  const prefix = options.prefix ?? "";
  const collected: RouteDefinition[] = [];
  // Controller-level middleware seeds the outer scope for every route.
  const outer: GuardScope = {
    ...emptyScope(),
    middleware: options.middleware ?? [],
  };
  const api = makeBuilder(prefix, outer, (r) => collected.push(r));
  options.routes(api);
  return { prefix, middleware: options.middleware ?? [], routes: collected };
}

/**
 * Bind route ids (`ControllerName.verb`). Pure (no engine); mounting onto
 * Elysia happens in `pipeline/` + `server/`. Throws on duplicates.
 */
export function bindRouteIds(
  name: string,
  controller: Controller
): RouteDefinition[] {
  const seen = new Set<string>();
  for (const route of controller.routes) {
    const id = deriveRouteId(
      name,
      route.method === "WS" ? "ws" : route.method.toLowerCase(),
      route.path
    );
    if (seen.has(id))
      throw new Error(`duplicate route id "${id}" in controller "${name}"`);
    seen.add(id);
    route.routeId = id;
  }
  return controller.routes;
}
