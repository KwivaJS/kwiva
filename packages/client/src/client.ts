// The `client` singleton — typed proxy over the app's routes (M4, 4.3).
//
// Config-built, no factory (ADR-0013): `import { client } from
// "@kwiva/client"` after boot wires it via `initClient` (config section +
// generated route map). Transport is Eden Treaty (ADR-0012), sealed here:
// the proxy walks treaty paths from route templates (`client.
// PostsController.get({ params })`), so app code never touches Eden.
// Eden's static types target Elysia 1.x — Kwiva supplies its own
// route-tree types over the untyped runtime proxy (ADR-0016).

import { treaty } from "@elysia/eden";
import {
  codeForStatus,
  normalizeError,
  type ErrorCode,
} from "@kwiva/core/errors";
import { isRecord } from "@kwiva/core/guards";

import { ClientRequestError, substitutePath } from "./route-codec";
import {
  validateClientConfig,
  type ClientConfig,
  type ClientErrorShape,
} from "./config";
import {
  createTokenRefreshFetch,
  type TokenRefreshOptions,
} from "./auth/token-refresh";
import type { CallOptions, TypedClient } from "./route-types";

export { substitutePath } from "./route-codec";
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

type AnyTreaty = Record<string, any>;

/** Shape Eden resolves a treaty call to (data or a normalized error). */
interface TreatyResponse {
  data: unknown;
  error: { status: number; value: unknown } | null;
  status: number;
}

interface BuiltClient {
  treaty: AnyTreaty;
  routes: RouteMap;
  config: ClientConfig;
}

let built: BuiltClient | undefined;

/**
 * Build (or rebuild) the singleton from config + routes. Boot calls this
 * once; tests re-call per case; `resetClient()` unconfigures.
 */
export function initClient(options: InitClientOptions): TypedClient {
  validateClientConfig(options);
  const headers =
    typeof options.headers === "function"
      ? options.headers
      : options.headers !== undefined
        ? { ...options.headers }
        : undefined;
  const fetcher =
    options.tokenRefresh === undefined
      ? options.fetch
      : createTokenRefreshFetch({
          ...options.tokenRefresh,
          ...(options.fetch !== undefined ? { fetch: options.fetch } : {}),
        });
  const treatyConfig: Record<string, unknown> = {
    ...(headers !== undefined ? { headers } : {}),
    ...(options.credentials !== undefined
      ? { fetch: { credentials: options.credentials } }
      : {}),
    ...(fetcher !== undefined ? { fetcher } : {}),
  };
  const raw =
    options.instance !== undefined
      ? treaty(options.instance as never, treatyConfig as never)
      : treaty(options.baseUrl, treatyConfig as never);
  built = {
    treaty: raw as unknown as AnyTreaty,
    routes: options.routes ?? {},
    config: options,
  };
  return client;
}

/** Forget the built client (tests). */
export function resetClient(): void {
  built = undefined;
}

function requireBuilt(): BuiltClient {
  if (built === undefined) {
    throw new Error(
      "client is not configured — boot must call initClient() (config `client` section + generated routes)"
    );
  }
  return built;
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

/** Read the built client's snapshot (throws when unconfigured). */
export function getClientSnapshot(): ClientSnapshot {
  const { config, routes } = requireBuilt();
  return {
    baseUrl: config.baseUrl,
    wsUrl: config.websocket?.url,
    routes,
    reconnect: config.websocket?.reconnect,
  };
}

/** Normalize an Eden failure into the framework error shape (then throw). */
export function toClientError(
  status: number,
  value: unknown
): ClientErrorShape {
  const normalized = normalizeError(value, status);
  return {
    code:
      isRecord(value) && normalized.code === "INTERNAL"
        ? codeForStatus(status)
        : normalized.code,
    message:
      normalized.message === "Internal error"
        ? `Request failed with status ${String(status)}`
        : normalized.message,
    status: normalized.status,
    ...(normalized.requestId !== undefined
      ? { requestId: normalized.requestId }
      : {}),
    ...(normalized.fields !== undefined ? { fields: normalized.fields } : {}),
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

// Only GET/HEAD put their options in the first treaty argument. Eden treats
// DELETE's first argument as a body, so it must use the (body, options) form.
const QUERY_METHODS = new Set(["GET", "HEAD"]);

function treatyDrift(routeId: string, segment: string): ClientRequestError {
  return new ClientRequestError(
    "NOT_FOUND",
    `route "${routeId}" does not match the treaty tree at "${segment}" (regenerate the route tree?)`,
    0
  );
}

/**
 * Walk a treaty node along already-encoded path segments. Treaty proxies are
 * functions, so both functions and plain objects are valid nodes; anything
 * else means the route map and the treaty tree have drifted.
 */
export function walkTreaty(
  root: AnyTreaty,
  segments: readonly string[],
  routeId: string
): AnyTreaty {
  let node: unknown = root;
  for (const segment of segments) {
    if (typeof node !== "function" && !isRecord(node)) {
      throw treatyDrift(routeId, segment);
    }
    node = (node as AnyTreaty)[segment];
  }
  if (typeof node !== "function" && !isRecord(node)) {
    throw treatyDrift(routeId, segments.at(-1) ?? "");
  }
  return node as AnyTreaty;
}

/** Execute one route call through the treaty transport. */
export async function callRoute(
  routeId: string,
  args?: Record<string, unknown>,
  opts: CallOptions = {}
): Promise<unknown> {
  const { treaty: root, routes, config } = requireBuilt();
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
  const segments = substitutePath(entry.path, params, routeId);
  const node = walkTreaty(root, segments, routeId);
  const method = entry.method.toUpperCase();
  const call = node[method.toLowerCase()] as unknown;
  if (typeof call !== "function") {
    throw new ClientRequestError(
      "NOT_FOUND",
      `route "${routeId}" has no "${method}" method in the treaty tree (regenerate the route tree?)`,
      0
    );
  }
  const query = mergeQuery(args?.["query"], opts.query);
  const headers = opts.headers;
  const fetchInit = opts.fetch;
  const callMethod = call as (
    ...callArgs: unknown[]
  ) => Promise<TreatyResponse>;
  let response: TreatyResponse;
  if (QUERY_METHODS.has(method)) {
    const first: Record<string, unknown> = {};
    if (query !== undefined) first["query"] = query;
    if (headers !== undefined) first["headers"] = headers;
    if (fetchInit !== undefined) first["fetch"] = fetchInit;
    response = await callMethod(first);
  } else {
    const body = args?.["body"];
    const second: Record<string, unknown> = {};
    if (query !== undefined) second["query"] = query;
    if (headers !== undefined) second["headers"] = headers;
    if (fetchInit !== undefined) second["fetch"] = fetchInit;
    response = await callMethod(body, second);
  }
  if (response.error !== null && response.error !== undefined) {
    const normalized = toClientError(
      response.error.status,
      response.error.value
    );
    const failure = new ClientRequestError(
      normalized.code as ErrorCode,
      normalized.message,
      normalized.status,
      {
        ...(normalized.requestId !== undefined
          ? { requestId: normalized.requestId }
          : {}),
        ...(normalized.fields !== undefined
          ? { fields: normalized.fields }
          : {}),
      }
    );
    // An observer must never replace the failure it is observing.
    try {
      config.onError?.(failure);
    } catch {
      // Observer failures are intentionally ignored; the normalized error wins.
    }
    throw failure;
  }
  return response.data;
}

/**
 * The singleton: `client.PostsController.get({ params })`. Types arrive via
 * `ClientRegister` augmentation (emitted by codegen); calls run through
 * Eden against the generated route map.
 */
const controllers = new Map<string, unknown>();

function controllerProxy(controller: string): unknown {
  const cached = controllers.get(controller);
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
        const call = (args?: Record<string, unknown>, opts?: CallOptions) =>
          callRoute(routeId, args, opts ?? {});
        methods.set(method, call);
        return call;
      },
    }
  );
  controllers.set(controller, proxy);
  return proxy;
}

export const client: TypedClient = new Proxy(
  {},
  {
    get(_target, controller: string | symbol): unknown {
      if (typeof controller !== "string") return undefined;
      return controllerProxy(controller);
    },
  }
) as TypedClient;
