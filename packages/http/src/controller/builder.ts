// Controller builder — collect `RouteDefinition`s from verb calls, merging
// guard scope (middleware/hooks/schemas) inward. Pure (no engine); the
// `defineController` factory wraps this in `define-controller.ts`.

import type { Contract, ContractRouteOptions } from "./define-contract";
import type {
  ControllerBuilder,
  GuardOptions,
  GuardScope,
  MiddlewareGroupOptions,
  RouteDefinition,
  RouteHandler,
  RouteOptions,
  WsOptions,
} from "./define-controller";

export const emptyScope = (): GuardScope => ({
  middleware: [],
  beforeHandle: [],
  afterHandle: [],
  bind: {},
});

function toArray<T>(value: T | T[]): T[] {
  return Array.isArray(value) ? value : [value];
}

export function mergeScope(
  outer: GuardScope,
  inner: GuardOptions | MiddlewareGroupOptions
): GuardScope {
  const group = inner as MiddlewareGroupOptions;
  return {
    ...(group.name !== undefined
      ? {
          name:
            outer.name === undefined
              ? group.name
              : `${outer.name}.${group.name}`,
        }
      : outer.name !== undefined
        ? { name: outer.name }
        : {}),
    bind: { ...outer.bind, ...group.bind },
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

type BuilderHandlerOrOptions =
  | RouteHandler
  | (RouteOptions & { handler: RouteHandler })
  | ContractRouteOptions<Contract, string>
  | WsOptions;

function fullPathOf(prefix: string, path: string): string {
  const cleanPrefix =
    prefix.endsWith("/") && prefix !== "/" ? prefix.slice(0, -1) : prefix;
  if (path === "/") return cleanPrefix === "" ? "/" : cleanPrefix;
  return `${cleanPrefix}${path.startsWith("/") ? path : `/${path}`}`;
}

/** Build one `RouteDefinition`, merging scoped middleware/hooks/schemas. */
function registerRoute(
  scope: GuardScope,
  prefix: string,
  method: RouteDefinition["method"],
  path: string,
  handlerOrOptions: BuilderHandlerOrOptions,
  macros: Record<string, unknown> | undefined
): RouteDefinition {
  const isWs = method === "WS";
  const opts = (
    typeof handlerOrOptions === "function"
      ? { handler: handlerOrOptions }
      : handlerOrOptions
  ) as RouteOptions & Partial<WsOptions>;
  return {
    method,
    path,
    fullPath: fullPathOf(prefix, path),
    input: opts.contract?.input ?? opts.input ?? scope.input,
    output: opts.contract?.output ?? opts.output ?? scope.output,
    contract: isWs ? undefined : opts.contract,
    ...(scope.name !== undefined ? { namePrefix: scope.name } : {}),
    ...(opts.name !== undefined ? { name: opts.name } : {}),
    ...(Object.keys({ ...scope.bind, ...(opts as RouteOptions).bind }).length >
    0
      ? { bind: { ...scope.bind, ...(opts as RouteOptions).bind } }
      : {}),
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
    permission: (opts as RouteOptions).permission,
    macros,
  };
}

export function makeBuilder(
  prefix: string,
  scope: GuardScope,
  collect: (route: RouteDefinition) => void
): ControllerBuilder {
  const register = (
    method: RouteDefinition["method"],
    path: string,
    handlerOrOptions: BuilderHandlerOrOptions,
    macros?: Record<string, unknown>
  ): RouteDefinition => {
    const route = registerRoute(
      scope,
      prefix,
      method,
      path,
      handlerOrOptions,
      macros
    );
    collect(route);
    return route;
  };
  return {
    get: (
      path: string,
      handlerOrOptions: BuilderHandlerOrOptions,
      macros?: Record<string, unknown>
    ) => register("GET", path, handlerOrOptions, macros),
    post: (
      path: string,
      handlerOrOptions: BuilderHandlerOrOptions,
      macros?: Record<string, unknown>
    ) => register("POST", path, handlerOrOptions, macros),
    put: (
      path: string,
      handlerOrOptions: BuilderHandlerOrOptions,
      macros?: Record<string, unknown>
    ) => register("PUT", path, handlerOrOptions, macros),
    patch: (
      path: string,
      handlerOrOptions: BuilderHandlerOrOptions,
      macros?: Record<string, unknown>
    ) => register("PATCH", path, handlerOrOptions, macros),
    delete: (
      path: string,
      handlerOrOptions: BuilderHandlerOrOptions,
      macros?: Record<string, unknown>
    ) => register("DELETE", path, handlerOrOptions, macros),
    ws: (path, options, macros) => register("WS", path, options, macros),
    guard: (options, setup) => {
      setup(makeBuilder(prefix, mergeScope(scope, options), collect));
    },
    group: (options, setup) => {
      const merged = mergeScope(scope, options);
      const innerPrefix = fullPathOf(prefix, options.prefix ?? "");
      setup(makeBuilder(innerPrefix, merged, collect));
    },
  };
}
