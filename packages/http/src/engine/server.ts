// HTTP kernel — owns the route table and the single dispatch path. Bun.serve
// lifecycle lives in `server/server.ts`; this module is the engine-neutral
// core: match (static map / radix), then run the compiled pipeline. WebSocket
// handshakes reuse the same pipeline and upgrade through the Bun server.

import type { AppContext } from "@kwivajs/core";

import type { RouteDefinition } from "../controller/define-controller";
import type { HttpContext } from "../pipeline/context";
import { error } from "../pipeline/error-map";
import { applyHeaders, stagedHeaders } from "../pipeline/headers";
import { splitUrl } from "./context";
import { methodNotAllowed } from "./errors";
import { EMPTY_PARAMS, Router } from "./router";
import { compileRoute, dispatch, type CompiledRoute } from "./pipeline";

/** The Bun server surface the kernel needs (socket address + upgrade). */
export interface KernelServer {
  requestIP(request: Request): { address: string } | null;
  upgrade(
    request: Request,
    options?: { data?: unknown; headers?: HeadersInit }
  ): boolean;
}

/** A raw fetch handler mounted under a path prefix (no Kwiva pipeline). */
export type RawHandler = (request: Request) => Response | Promise<Response>;

interface PipelineEntry {
  readonly kind: "pipeline";
  readonly compiled: CompiledRoute;
}

interface RawEntry {
  readonly kind: "raw";
  readonly handler: RawHandler;
}

type KernelRoute = PipelineEntry | RawEntry;

export interface HttpKernel {
  /** Compile + register routes (HTTP and WS) for one app kernel. */
  addRoutes(
    routes: RouteDefinition[],
    app: AppContext,
    resolvers?: Array<[string, unknown]>
  ): void;
  /**
   * Register a raw fetch handler for every method at `prefix` and below. It
   * participates in route precedence (exact/static wins over the page
   * fallback) but skips body parsing and the Kwiva pipeline.
   */
  addRaw(prefix: string, handler: RawHandler): void;
  /**
   * Serve one request. The fallback runs when no route matches the path at
   * all; 405 is decided here. Resolves `undefined` only after a WS upgrade.
   * Returns synchronously when nothing has to be awaited.
   */
  handle(
    request: Request,
    server?: KernelServer | null,
    fallback?: (request: Request) => Response | Promise<Response>
  ): Response | undefined | Promise<Response | undefined>;
  readonly routeCount: number;
}

export function createKernel(): HttpKernel {
  const router = new Router<KernelRoute>();
  let hasWsRoutes = false;
  return {
    addRoutes(routes, app, resolvers) {
      for (const route of routes) {
        if (route.method === "WS") hasWsRoutes = true;
        router.add(route.method, route.fullPath, {
          kind: "pipeline",
          compiled: compileRoute(route, app, resolvers),
        });
      }
    },
    addRaw(prefix, handler) {
      const clean =
        prefix.length > 1 && prefix.endsWith("/")
          ? prefix.slice(0, -1)
          : prefix;
      const base = clean === "" ? "/" : clean;
      const entry: RawEntry = { kind: "raw", handler };
      router.add("*", base, entry);
      router.add("*", base === "/" ? "/*" : `${base}/*`, entry);
    },
    handle(request, server = null, fallback) {
      return handleRequest(router, request, server, fallback, hasWsRoutes);
    },
    get routeCount() {
      return router.size;
    },
  };
}

function isUpgrade(request: Request): boolean {
  return (request.headers.get("upgrade") ?? "").toLowerCase() === "websocket";
}

/** `Allow` for a 405: HEAD mirrors GET; WS is not an HTTP method. */
function allowList(allowed: readonly string[]): string[] {
  const out = allowed.filter((method) => method !== "WS");
  if (out.includes("GET") && !out.includes("HEAD")) out.push("HEAD");
  return out.sort();
}

/** OPTIONS preflight: reuse the route's pipeline when it carries CORS. */
function preflightOf(
  router: Router<KernelRoute>,
  pathname: string
): { route: CompiledRoute; params: Record<string, string> } | undefined {
  const any = router.matchAny(pathname);
  if (any === undefined || any.route.kind !== "pipeline") return undefined;
  const route = any.route.compiled;
  const carriesPreflight = route.chain.some((step) => step.preflight === true);
  return carriesPreflight ? { route, params: any.params } : undefined;
}

/** Drop the body (HEAD served through the GET fallback). */
function withoutBody(response: Response): Response {
  if (response.body === null) return response;
  return new Response(null, {
    status: response.status,
    statusText: response.statusText,
    headers: response.headers,
  });
}

/** Run one matched kernel entry (raw mount or compiled pipeline route). */
async function runEntry(
  entry: KernelRoute,
  request: Request,
  params: Record<string, string>,
  search: string,
  server: KernelServer | null,
  onWs?: (route: CompiledRoute) => Promise<Response | undefined>
): Promise<Response | undefined> {
  if (entry.kind === "raw") return entry.handler(request);
  if (onWs !== undefined) return onWs(entry.compiled);
  return dispatch(entry.compiled, request, params, search, { server });
}

function handleRequest(
  router: Router<KernelRoute>,
  request: Request,
  server: KernelServer | null,
  fallback?: (request: Request) => Response | Promise<Response>,
  hasWsRoutes = true
): Response | undefined | Promise<Response | undefined> {
  const { pathname, search } = splitUrl(request.url);
  // The Request constructor normalizes standard methods to uppercase.
  const method = request.method;
  // A WS handshake is a GET; when no WS route exists the header probe is dead
  // weight on every request.
  if (hasWsRoutes && method === "GET" && isUpgrade(request)) {
    const ws = router.match("WS", pathname);
    if (ws.type === "match") {
      return runEntry(ws.route, request, ws.params, search, server, (route) =>
        dispatch(route, request, ws.params, search, {
          server,
          onUpgrade: (ctx) => upgradeTo(server, request, route, ctx),
        })
      );
    }
  }
  // Static fast path: no match wrapper and shared empty params.
  const staticEntry = router.staticRoute(method, pathname);
  if (staticEntry !== undefined) {
    if (staticEntry.kind === "raw") return staticEntry.handler(request);
    return dispatch(staticEntry.compiled, request, EMPTY_PARAMS, search, {
      server,
    });
  }
  const match = router.match(method, pathname);
  if (match.type === "match") {
    const entry = match.route;
    if (entry.kind === "raw") return entry.handler(request);
    return dispatch(entry.compiled, request, match.params, search, { server });
  }
  if (method === "OPTIONS") {
    const preflight = preflightOf(router, pathname);
    if (preflight !== undefined) {
      return dispatch(preflight.route, request, preflight.params, search, {
        server,
      });
    }
  }
  if (method === "HEAD") {
    const get = router.match("GET", pathname);
    if (get.type === "match") {
      return runEntry(get.route, request, get.params, search, server).then(
        (response) =>
          response === undefined ? undefined : withoutBody(response)
      );
    }
  }
  if (match.type === "method") {
    const allowed = allowList(match.allowed);
    if (allowed.length > 0) return methodNotAllowed(allowed);
  }
  return fallback === undefined ? undefined : fallback(request);
}

/** Accept a WS upgrade; failures keep the contract + staged headers. */
function upgradeTo(
  server: KernelServer | null,
  request: Request,
  route: CompiledRoute,
  ctx: HttpContext
): Response | undefined {
  if (server === null) {
    return applyHeaders(
      ctx,
      error("BAD_REQUEST", "WebSocket upgrade requires a listening server")
    );
  }
  const headers = stagedHeaders(ctx);
  const upgraded = server.upgrade(request, {
    ...(headers !== undefined ? { headers } : {}),
    data: { kwiva: ctx, route: route.definition },
  });
  if (upgraded) return undefined;
  return applyHeaders(ctx, error("INTERNAL", "WebSocket upgrade failed"));
}
