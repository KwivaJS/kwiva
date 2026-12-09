// Elysia server bootstrap — the only place the `elysia` engine is
// instantiated for serving (ADR-0011). Route compilation (controller/),
// the lifecycle mapping (pipeline/), and WS routes mount onto the instance
// created here. `app.handle` is the web-standard entry the dev edge and
// tests invoke; `mount()` is the plugin slot the M4 toolchain uses.

import { Elysia } from "elysia";

import { drainAllWaitUntil } from "../pipeline/context";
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
   * Mount a plugin onto the underlying engine (internal/dev mount point;
   * owned by the M4 toolchain and the CLI — app code never calls this).
   */
  mount(plugin: unknown): AppServer;
}

/** Create the HTTP server (Elysia-powered, sealed behind @kwiva/http). */
export function createServer(options: ServerOptions = {}): AppServer {
  const elysia = new Elysia();
  const { port: _port, ...limits } = options;
  let currentPort = options.port ?? 3000;
  let listening = false;

  const api: AppServer = {
    get port() {
      return currentPort;
    },
    get url() {
      return `http://localhost:${currentPort}`;
    },
    async start(port = currentPort) {
      currentPort = port;
      elysia.listen({ port, ...limits });
      listening = true;
      const engine = (elysia as unknown as { server?: UpgradeServer }).server;
      if (engine !== undefined) {
        patchUpgradeHeaders(engine);
        if (typeof engine.port === "number") currentPort = engine.port;
      }
      return api;
    },
    async stop() {
      if (listening) {
        await elysia.stop();
        listening = false;
      }
    },
    async shutdown() {
      await drainAllWaitUntil();
      if (listening) {
        await elysia.stop();
        listening = false;
      }
    },
    handle(request: Request): Promise<Response> {
      return elysia.handle(request);
    },
    mount(plugin: unknown) {
      elysia.use(plugin as never);
      return api;
    },
  };
  instances.set(api, elysia);
  return api;
}

const instances = new WeakMap<object, Elysia>();

/** The Bun server surface used here (port + WebSocket upgrade). */
interface UpgradeServer {
  readonly port?: number;
  upgrade(
    request: Request,
    options?: { headers?: unknown; data?: unknown }
  ): boolean;
}

const patchedUpgrades = new WeakSet<object>();

/**
 * Bun 1.4 rejects Elysia RC's plain-object upgrade headers ("must be a Headers
 * or an object"); a Headers instance carrying the same values is accepted.
 */
function patchUpgradeHeaders(server: UpgradeServer): void {
  if (patchedUpgrades.has(server)) return;
  patchedUpgrades.add(server);
  const original = server.upgrade.bind(server);
  server.upgrade = (request, options) => {
    const headers = options?.headers;
    if (
      headers !== undefined &&
      headers !== null &&
      !(headers instanceof Headers) &&
      !Array.isArray(headers)
    ) {
      options = {
        ...options,
        headers: new Headers(headers as Record<string, string>),
      };
    }
    return original(request, options);
  };
}

/** Internal: the Elysia instance behind an AppServer (boot/mount code only). */
export function getElysia(server: AppServer): Elysia {
  const elysia = instances.get(server);
  if (elysia === undefined) throw new Error("unknown server instance");
  return elysia;
}
