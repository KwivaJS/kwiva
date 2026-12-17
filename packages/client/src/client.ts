// The `client` singleton — typed proxy over the app's routes (M4, 4.3).
//
// Config-built, no factory (ADR-0013): `import { client } from
// "@kwivajs/client"` after boot wires it via `initClient` (config section +
// generated route map). Transport is native `fetch` over the generated route
// map (ADR-0012), sealed here: the proxy resolves a route id to its method
// and path template (`client.PostsController.get({ params })`), so app code
// never touches the transport.

import { type ErrorCode } from "@kwivajs/core/errors";
import { isRecord } from "@kwivajs/core/guards";

import { toClientError } from "./client-errors";
import { buildRouteUrl, ClientRequestError } from "./route-codec";
import { validateClientConfig, type ClientConfig } from "./config";
import {
  createTokenRefreshFetch,
  type FetchLike,
  type TokenRefreshOptions,
} from "./auth/token-refresh";
import type { CallOptions, TypedClient } from "./route-types";

export { substitutePath } from "./route-codec";
export { toClientError } from "./client-errors";
export type { CallOptions } from "./route-types";

/** Runtime route map (generated `routePaths` + method per route id). */
export interface RouteMapEntry {
  readonly method: string;
  readonly path: string;
}

/** Runtime route map keyed by route id (`PostsController.get`). */
export type RouteMap = Record<string, RouteMapEntry>;

/** In-process server handle (SSR: zero-hop calls through `handle`). */
export interface ServerHandle {
  handle(request: Request): Promise<Response>;
}

/** Options for `initClient` (config section + generated wiring). */
export interface InitClientOptions extends ClientConfig {
  /** Generated runtime route map (`route-tree.gen.ts`). */
  routes?: RouteMap;
  /** In-process server (SSR prefetch without HTTP). */
  instance?: ServerHandle;
  /** Refresh-and-retry fetch wrapper (installed around `fetch`). */
  tokenRefresh?: Omit<TokenRefreshOptions, "fetch">;
}

interface BuiltClient {
  routes: RouteMap;
  config: InitClientOptions;
  fetcher: FetchLike;
}

/** One client's private state: transport, route map, config, proxy cache. */
interface ClientScope {
  built: BuiltClient | undefined;
  controllers: Map<string, unknown>;
}

/** A route call bound to one scope. */
type RouteCall = (
  routeId: string,
  args?: Record<string, unknown>,
  opts?: CallOptions
) => Promise<unknown>;

/** Resolve the outgoing fetch: custom adapter, then token refresh on top. */
function resolveFetcher(options: InitClientOptions): FetchLike {
  if (options.tokenRefresh !== undefined) {
    return createTokenRefreshFetch({
      ...options.tokenRefresh,
      ...(options.fetch !== undefined ? { fetch: options.fetch } : {}),
    });
  }
  return options.fetch ?? ((input, init) => globalThis.fetch(input, init));
}

/** Point a scope at a config section + generated route map. */
function configureScope(scope: ClientScope, options: InitClientOptions): void {
  validateClientConfig(options);
  scope.built = {
    routes: options.routes ?? {},
    config: options,
    fetcher: resolveFetcher(options),
  };
  scope.controllers.clear();
}

/** The process singleton's scope (the deprecated facade reads it). */
const defaultScope: ClientScope = { built: undefined, controllers: new Map() };

/**
 * Build (or rebuild) the singleton from config + routes. Boot calls this
 * once; tests re-call per case; `resetClient()` unconfigures.
 *
 * @deprecated The singleton is a facade for boot and the hooks; use
 * `createClient()` for an instance-scoped client.
 */
export function initClient(options: InitClientOptions): TypedClient {
  configureScope(defaultScope, options);
  return client;
}

/**
 * Create an isolated client instance from config + routes. Each instance
 * owns its transport, route map, config, and proxy cache: calls never
 * observe another instance's state.
 */
export function createClient(options: InitClientOptions): TypedClient {
  const scope: ClientScope = { built: undefined, controllers: new Map() };
  configureScope(scope, options);
  return scopeProxy(scope);
}

/** Forget the singleton's built client (tests). */
export function resetClient(): void {
  defaultScope.built = undefined;
  defaultScope.controllers.clear();
}

/** Locale configured for the singleton client (BCP 47), when set. */
export function clientLocale(): string | undefined {
  return defaultScope.built?.config.locale;
}

function requireBuilt(scope: ClientScope): BuiltClient {
  if (scope.built === undefined) {
    throw new Error(
      "client is not configured — boot must call initClient() (config `client` section + generated routes)"
    );
  }
  return scope.built;
}

/** Snapshot of the built client for hooks (WS url, routes, reconnect). */
export interface ClientSnapshot {
  baseUrl: string;
  wsUrl: string | undefined;
  routes: RouteMap;
  reconnect:
    | NonNullable<NonNullable<ClientConfig["websocket"]>["reconnect"]>
    | undefined;
}

/** Read the singleton's snapshot (throws when unconfigured). */
export function getClientSnapshot(): ClientSnapshot {
  const { config, routes } = requireBuilt(defaultScope);
  return {
    baseUrl: config.baseUrl,
    wsUrl: config.websocket?.url,
    routes,
    reconnect: config.websocket?.reconnect,
  };
}

function mergeQuery(
  argsQuery: unknown,
  optsQuery: CallOptions["query"]
): Record<string, string> | undefined {
  const merged: Record<string, string> = {};
  if (isRecord(argsQuery)) {
    for (const [key, value] of Object.entries(argsQuery)) {
      if (value !== undefined && value !== null) merged[key] = String(value);
    }
  }
  if (optsQuery !== undefined) {
    for (const [key, value] of Object.entries(optsQuery)) {
      if (value === undefined) delete merged[key];
      else merged[key] = String(value);
    }
  }
  return Object.keys(merged).length > 0 ? merged : undefined;
}

/** Config headers (object or function), then per-call overrides. */
function resolveHeaders(
  config: ClientConfig,
  overrides: Record<string, string> | undefined
): Record<string, string> {
  const base =
    typeof config.headers === "function" ? config.headers() : config.headers;
  return { ...base, ...overrides };
}

function hasHeader(headers: Record<string, string>, name: string): boolean {
  const wanted = name.toLowerCase();
  return Object.keys(headers).some((key) => key.toLowerCase() === wanted);
}

/** Build the request init: method, merged headers, credentials, body. */
function buildRequestInit(
  method: string,
  body: unknown,
  headers: Record<string, string>,
  credentials: RequestCredentials | undefined,
  extra: CallOptions["fetch"]
): RequestInit {
  const upper = method.toUpperCase();
  const sendsBody = body !== undefined && upper !== "GET" && upper !== "HEAD";
  const merged = { ...headers };
  if (sendsBody && !hasHeader(merged, "content-type")) {
    merged["content-type"] = "application/json";
  }
  return {
    method: upper,
    headers: merged,
    ...(credentials !== undefined ? { credentials } : {}),
    ...(sendsBody ? { body: JSON.stringify(body) } : {}),
    ...extra,
  };
}

/** Decode a response: 204/empty is `undefined`, JSON stays structured. */
async function parseResponse(response: Response): Promise<unknown> {
  if (response.status === 204) return undefined;
  const text = await response.text();
  if (text === "") return undefined;
  const contentType = (
    response.headers.get("content-type") ?? ""
  ).toLowerCase();
  return contentType.includes("application/json") ? JSON.parse(text) : text;
}

/** Normalize a failed response, observe it, and return the thrown error. */
function requestFailure(
  status: number,
  value: unknown,
  config: ClientConfig
): ClientRequestError {
  const normalized = toClientError(status, value);
  const failure = new ClientRequestError(
    normalized.code as ErrorCode,
    normalized.message,
    normalized.status,
    {
      ...(normalized.requestId !== undefined
        ? { requestId: normalized.requestId }
        : {}),
      ...(normalized.fields !== undefined ? { fields: normalized.fields } : {}),
    }
  );
  // An observer must never replace the failure it is observing.
  try {
    config.onError?.(failure);
  } catch {
    // Observer failures are intentionally ignored; the normalized error wins.
  }
  return failure;
}

/** Execute one route call on the singleton through the fetch transport. */
export async function callRoute(
  routeId: string,
  args?: Record<string, unknown>,
  opts: CallOptions = {}
): Promise<unknown> {
  return callRouteIn(defaultScope, routeId, args, opts);
}

/** Execute one route call against a scope's own transport. */
async function callRouteIn(
  scope: ClientScope,
  routeId: string,
  args?: Record<string, unknown>,
  opts: CallOptions = {}
): Promise<unknown> {
  const { routes, config, fetcher } = requireBuilt(scope);
  const entry = routes[routeId];
  if (entry === undefined) {
    throw new ClientRequestError(
      "NOT_FOUND",
      `unknown route "${routeId}" (regenerate the route tree?)`,
      0
    );
  }
  const params = isRecord(args?.["params"])
    ? (args?.["params"] as Record<string, string>)
    : undefined;
  const query = mergeQuery(args?.["query"], opts.query);
  const url = buildRouteUrl(config.baseUrl, entry.path, params, routeId, query);
  const init = buildRequestInit(
    entry.method,
    args?.["body"],
    resolveHeaders(config, opts.headers),
    config.credentials,
    opts.fetch
  );
  const response =
    config.instance !== undefined
      ? await config.instance.handle(new Request(url, init))
      : await fetcher(url, init);
  const parsed = await parseResponse(response);
  if (!response.ok) {
    throw requestFailure(response.status, parsed, config);
  }
  return parsed;
}

/** Cache one controller proxy per scope, bound to that scope's route call. */
function controllerProxy(
  controller: string,
  cache: Map<string, unknown>,
  call: RouteCall
): unknown {
  const cached = cache.get(controller);
  if (cached !== undefined) return cached;
  const methods = new Map<string, unknown>();
  const proxy = new Proxy(
    {},
    {
      get(_inner, method: string | symbol): unknown {
        if (typeof method !== "string") return undefined;
        if (method === "then") return undefined; // never thenable
        const cachedMethod = methods.get(method);
        if (cachedMethod !== undefined) return cachedMethod;
        const routeId = `${controller}.${method}`;
        const callMethod = (
          args?: Record<string, unknown>,
          opts?: CallOptions
        ) => call(routeId, args, opts ?? {});
        methods.set(method, callMethod);
        return callMethod;
      },
    }
  );
  cache.set(controller, proxy);
  return proxy;
}

/** The typed proxy over one scope's route map. */
function scopeProxy(scope: ClientScope): TypedClient {
  return new Proxy(
    {},
    {
      get(_target, controller: string | symbol): unknown {
        if (typeof controller !== "string") return undefined;
        return controllerProxy(
          controller,
          scope.controllers,
          (routeId, args, opts) => callRouteIn(scope, routeId, args, opts)
        );
      },
    }
  ) as TypedClient;
}

/**
 * The singleton: `client.PostsController.get({ params })`. Types arrive via
 * `ClientRegister` augmentation (emitted by codegen); calls run through the
 * native fetch transport against the generated route map.
 *
 * @deprecated Use `createClient()` for an instance-scoped client; the
 * singleton remains for boot and the hooks.
 */
export const client: TypedClient = scopeProxy(defaultScope);
