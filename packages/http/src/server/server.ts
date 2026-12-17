// Server bootstrap — Kwiva owns Bun.serve (listen/handle/close) and serves
// every controller, auto-REST, page, docs and WebSocket route through the
// engine in `../engine/`. `mountFetch` is the only external-handler seam; the
// request fallback is the contract 404.

import type { RouteDefinition } from "../controller/define-controller";
import {
  createKernel,
  type HttpKernel,
  type KernelServer,
} from "../engine/server";
import { notFound } from "../engine/errors";
import { drainAllWaitUntil, type HttpContext } from "../pipeline/context";
import {
  handleWsClose,
  handleWsMessage,
  openConnection,
} from "../websocket/connection";
import type { ServerLimits } from "./options";

export interface ServerOptions extends ServerLimits {
  port?: number;
}

export interface AppServer {
  readonly port: number;
  readonly url: string;
  /** Start listening (default: configured port). Resolves when ready. */
  start(port?: number): Promise<AppServer>;
  /** Stop listening. */
  stop(): Promise<void>;
  /** Drain pending work, then stop listening (graceful shutdown). */
  shutdown(): Promise<void>;
  /** Web-standard entry: serve one request without listening. */
  handle(request: Request): Promise<Response>;
  /**
   * Mount a raw fetch handler under a path prefix (engine-neutral plugin
   * slot, e.g. an external auth handler). Matched after Kwiva routes.
   */
  mountFetch(
    prefix: string,
    handler: (request: Request) => Response | Promise<Response>
  ): AppServer;
  /**
   * Install the fallback for requests no route matches: it runs before the
   * default 404 and never for a 405 (a matched path with a wrong method).
   */
  setFallback(
    handler: (request: Request) => Response | Promise<Response>
  ): AppServer;
}

/** Data carried on each Bun WebSocket connection. */
export interface WsData {
  kwiva: HttpContext;
  route: RouteDefinition;
}

interface ServerState {
  readonly kernel: HttpKernel;
  bun?: Bun.Server<WsData>;
  /** Unmatched-request fallback (default: the contract 404). */
  fallback: (request: Request) => Response | Promise<Response>;
}

const states = new WeakMap<AppServer, ServerState>();

function stateOf(server: AppServer): ServerState {
  const state = states.get(server);
  if (state === undefined) throw new Error("unknown server instance");
  return state;
}

/** Internal: the HTTP kernel behind an AppServer (boot/mount code only). */
export function engineOf(server: AppServer): HttpKernel {
  return stateOf(server).kernel;
}

/** Bun WebSocket handlers bridged to the connection state machine. */
function websocketHandler(): Bun.WebSocketHandler<WsData> {
  return {
    open(ws) {
      openConnection(ws, ws.data.kwiva.context, ws.data.route);
    },
    message(ws, message) {
      handleWsMessage(ws, message);
    },
    close(ws) {
      handleWsClose(ws);
    },
  };
}

/** Start Bun.serve with the kernel fetch handler; returns the bound port. */
function listen(
  state: ServerState,
  limits: ServerLimits,
  port: number
): number {
  const bun = Bun.serve<WsData>({
    port,
    ...(limits.hostname !== undefined ? { hostname: limits.hostname } : {}),
    ...(limits.maxRequestBodySize !== undefined
      ? { maxRequestBodySize: limits.maxRequestBodySize }
      : {}),
    ...(limits.idleTimeout !== undefined
      ? { idleTimeout: limits.idleTimeout }
      : {}),
    ...(limits.reusePort !== undefined ? { reusePort: limits.reusePort } : {}),
    ...(limits.development !== undefined
      ? { development: limits.development }
      : {}),
    fetch: (request, bunServer) =>
      state.kernel.handle(
        request,
        bunServer as unknown as KernelServer,
        state.fallback
      ),
    websocket: websocketHandler(),
  });
  state.bun = bun;
  return bun.port ?? port;
}

/** Create the HTTP server (Bun-backed, sealed behind @kwivajs/http). */
export function createServer(options: ServerOptions = {}): AppServer {
  const { port: _port, ...limits } = options;
  const state: ServerState = {
    kernel: createKernel(),
    fallback: () => notFound(),
  };
  let currentPort = options.port ?? 3000;

  const api: AppServer = {
    get port() {
      return currentPort;
    },
    get url() {
      return `http://localhost:${currentPort}`;
    },
    async start(port = currentPort) {
      if (state.bun === undefined) {
        currentPort = listen(state, limits, port);
      }
      return api;
    },
    async stop() {
      const bun = state.bun;
      if (bun === undefined) return;
      state.bun = undefined;
      await bun.stop(true);
    },
    async shutdown() {
      await drainAllWaitUntil();
      await api.stop();
    },
    async handle(request) {
      const response = await state.kernel.handle(request, null, state.fallback);
      return response ?? notFound();
    },
    mountFetch(prefix, handler) {
      state.kernel.addRaw(prefix, handler);
      return api;
    },
    setFallback(handler) {
      state.fallback = handler;
      return api;
    },
  };
  states.set(api, state);
  return api;
}
