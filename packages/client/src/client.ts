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
import { isRecord } from "@kwiva/core/guards";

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

const STATUS_CODES: Record<number, string> = {
  400: "BAD_REQUEST",
  401: "UNAUTHORIZED",
  403: "FORBIDDEN",
  404: "NOT_FOUND",
  409: "CONFLICT",
  422: "VALIDATION",
  429: "RATE_LIMITED",
};

/** Normalize an Eden failure into the framework error shape (then throw). */
export function toClientError(
  status: number,
  value: unknown
): ClientErrorShape {
  if (isRecord(value) && isRecord(value["error"])) {
    const body = value["error"];
    return {
      code: typeof body["code"] === "string" ? body["code"] : "INTERNAL",
      message:
        typeof body["message"] === "string"
          ? body["message"]
          : `Request failed with status ${String(status)}`,
      ...(typeof body["requestId"] === "string"
        ? { requestId: body["requestId"] }
        : {}),
      ...(isRecord(body["fields"]) ? { fields: body["fields"] } : {}),
      status,
    };
  }
  return {
    code: STATUS_CODES[status] ?? "INTERNAL",
    message: `Request failed with status ${String(status)}`,
    status,
  };
}

/** Substitute `:params` from args (throws when a segment is missing). */
export function substitutePath(
  template: string,
  params: Record<string, string> | undefined,
  routeId: string
): string[] {
  return template
    .split("/")
    .filter(Boolean)
    .map((segment) => {
      if (!segment.startsWith(":")) return segment;
      const name = segment.slice(1);
      const value = params?.[name];
      if (value === undefined || value === "") {
        throw {
          code: "VALIDATION",
          message: `missing path param "${name}" for route "${routeId}"`,
          status: 0,
        } satisfies ClientErrorShape;
      }
      return value;
    });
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

/** Execute one route call through the treaty transport. */
export async function callRoute(
  routeId: string,
  args?: Record<string, unknown>,
  opts: CallOptions = {}
): Promise<unknown> {
  const { treaty: root, routes, config } = requireBuilt();
  const entry = routes[routeId];
  if (entry === undefined) {
    throw {
      code: "NOT_FOUND",
      message: `unknown route "${routeId}" (regenerate the route tree?)`,
      status: 0,
    } satisfies ClientErrorShape;
  }
  const params = isRecord(args?.["params"])
    ? (args?.["params"] as Record<string, string>)
    : undefined;
  const segments = substitutePath(entry.path, params, routeId);
  let node: AnyTreaty = root;
  for (const segment of segments) node = node[segment] as AnyTreaty;
  const method = entry.method.toUpperCase();
  const query = mergeQuery(args?.["query"], opts.query);
  const headers = opts.headers;
  const fetchInit = opts.fetch;
  let response: {
    data: unknown;
    error: { status: number; value: unknown } | null;
    status: number;
  };
  if (QUERY_METHODS.has(method)) {
    const first: Record<string, unknown> = {};
    if (query !== undefined) first["query"] = query;
    if (headers !== undefined) first["headers"] = headers;
    if (fetchInit !== undefined) first["fetch"] = fetchInit;
    response = (await node[method.toLowerCase()](first)) as typeof response;
  } else {
    const body = args?.["body"];
    const second: Record<string, unknown> = {};
    if (query !== undefined) second["query"] = query;
    if (headers !== undefined) second["headers"] = headers;
    if (fetchInit !== undefined) second["fetch"] = fetchInit;
    response = (await node[method.toLowerCase()](
      body,
      second
    )) as typeof response;
  }
  if (response.error !== null && response.error !== undefined) {
    const normalized = toClientError(
      response.error.status,
      response.error.value
    );
    config.onError?.(normalized);
    throw normalized;
  }
  return response.data;
}

/**
 * The singleton: `client.PostsController.get({ params })`. Types arrive via
 * `ClientRegister` augmentation (emitted by codegen); calls run through
 * Eden against the generated route map.
 */
export const client: TypedClient = new Proxy(
  {},
  {
    get(_target, controller: string | symbol): unknown {
      if (typeof controller !== "string") return undefined;
      return new Proxy(
        {},
        {
          get(_inner, method: string | symbol): unknown {
            if (typeof method !== "string") return undefined;
            if (method === "then") return undefined; // never thenable
            const routeId = `${controller}.${method}`;
            return (args?: Record<string, unknown>, opts?: CallOptions) =>
              callRoute(routeId, args, opts ?? {});
          },
        }
      );
    },
  }
) as TypedClient;
