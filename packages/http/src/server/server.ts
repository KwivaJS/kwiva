// Elysia server bootstrap — the only place the `elysia` engine is
// instantiated for serving (ADR-0011). Route compilation (controller/),
// the lifecycle mapping (pipeline/), and WS routes mount onto the instance
// created here. `app.handle` is the web-standard entry the dev edge and
// tests invoke; `mount()` is the plugin slot the M4 toolchain uses.

import { Elysia } from "elysia";

import { drainAllWaitUntil } from "../pipeline/context";

export interface ServerOptions {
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
      elysia.listen(port);
      listening = true;
      const actual = (elysia as unknown as { server?: { port?: number } })
        .server?.port;
      if (typeof actual === "number") currentPort = actual;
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

/** Internal: the Elysia instance behind an AppServer (boot/mount code only). */
export function getElysia(server: AppServer): Elysia {
  const elysia = instances.get(server);
  if (elysia === undefined) throw new Error("unknown server instance");
  return elysia;
}
