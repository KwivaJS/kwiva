// @kwiva/testing — `withApp` test harness (ADR-0024).
//
// Boots the real app in-process through the shared `bootAppFromRoot` seam,
// wires the fresh-PGLite-per-test lifecycle by default (each test file is
// hermetic, per `10-database.md`), hands the test an in-process client,
// and tears down every module-global the boot touched.
// Sequential per file by default: nested `withApp` throws. Pass
// `nesting: "reuse"` to join the active boot instead (ADR-0138/R-11).

import { resetDefaultRegistry } from "@kwiva/auth";
import {
  resetQueryClient,
  resetClient,
  type RouteMap,
  type TypedClient,
} from "@kwiva/client";
import type { ConfigDefinition, UnitRegistry } from "@kwiva/core";
import { setupTestDb, teardownTestDb } from "@kwiva/data/testing";
import {
  resetChannels,
  resetHub,
  type AppServer,
  type Controller,
  type ManifestEntry,
} from "@kwiva/http";

import { bootAppFromRoot } from "../boot/boot-app-root";
import { createTestClient } from "./create-test-client";

/** The context handed to a `withApp` callback. */
export interface WithAppContext {
  /** The HTTP server (never listened; call `handle(req)`). */
  server: AppServer;
  /** Web-standard entry bound to the server. */
  handler: (request: Request) => Promise<Response>;
  /** Convenience HTTP verbs over `handler` (no listening port). */
  http: HttpHelpers;
  /** The in-process typed client. */
  client: TypedClient;
  /** The assembled unit registry (discovery). */
  registry: UnitRegistry;
  /** The loaded config (`src/config/*.ts`). */
  config: ConfigDefinition;
  /** The route manifest returned by `bootApp`. */
  manifest: ManifestEntry[];
}

/** In-process HTTP verb helpers bound to a handler. */
export interface HttpHelpers {
  get(path: string, init?: RequestInit): Promise<Response>;
  post(path: string, init?: RequestInit): Promise<Response>;
  put(path: string, init?: RequestInit): Promise<Response>;
  patch(path: string, init?: RequestInit): Promise<Response>;
  delete(path: string, init?: RequestInit): Promise<Response>;
  request(method: string, path: string, init?: RequestInit): Promise<Response>;
}

/**
 * Build HTTP verb helpers over any in-process handler (no listening port).
 * `withApp` uses this internally; other harnesses can reuse it directly.
 */
export function createHttpHelpers(
  handler: (request: Request) => Promise<Response>,
  baseUrl = "http://localhost"
): HttpHelpers {
  const request = (
    method: string,
    path: string,
    init?: RequestInit
  ): Promise<Response> =>
    handler(new Request(new URL(path, baseUrl), { ...(init ?? {}), method }));
  return {
    request,
    get: (path, init) => request("GET", path, init),
    post: (path, init) => request("POST", path, init),
    put: (path, init) => request("PUT", path, init),
    patch: (path, init) => request("PATCH", path, init),
    delete: (path, init) => request("DELETE", path, init),
  };
}

/** Options for `withApp`. */
export interface WithAppOptions {
  /** App root (default `process.cwd()`). */
  cwd?: string;
  /** App name carried into assembly (default `"test"`). */
  name?: string;
  /** Fresh in-memory PGLite lifecycle (default `true`; `false` skips it). */
  db?: boolean;
  /** Explicit route map for the test client. */
  routes?: RouteMap;
  /** Base URL for the in-process client (default `"http://localhost"`). */
  baseUrl?: string;
  /** Controllers mounted after the discovered ones. */
  extraControllers?: Array<{ name: string; controller: Controller }>;
  /** Client script URL for page rendering. */
  clientScript?: string;
  /** Extra scripts injected into page rendering. */
  extraScripts?: string[];
  /** Service bag for the app context. */
  services?: Record<string, unknown>;
  /** State bag for the app context. */
  state?: Record<string, unknown>;
  /** Decorations for the app context. */
  decorate?: Record<string, unknown>;
  /** Per-request resolver pairs (`ctx.<name>`), ADR-0138. */
  resolve?: Record<string, unknown>;
  /**
   * Nested calls: `"throw"` (default) rejects, `"reuse"` joins the active
   * boot with its options ignored and no extra teardown.
   */
  nesting?: "throw" | "reuse";
}

let active = false;
let activeContext: WithAppContext | undefined;

/** Reset every module-global the boot touched. */
async function teardown(server: AppServer): Promise<void> {
  resetClient();
  resetQueryClient();
  resetDefaultRegistry();
  resetChannels();
  resetHub();
  await teardownTestDb();
  await server.stop();
}

/**
 * Boot the app in-process, run `fn`, then tear down. Nested `withApp`
 * calls throw (the harness is sequential per test file).
 */
export async function withApp<T>(
  fn: (ctx: WithAppContext) => T | Promise<T>,
  options: WithAppOptions = {}
): Promise<T> {
  if (active) {
    if (options.nesting === "reuse" && activeContext !== undefined) {
      return await fn(activeContext);
    }
    throw new Error(
      "nested withApp is not supported — wait for the outer call to finish"
    );
  }
  active = true;
  const cwd = options.cwd ?? process.cwd();
  const useDb = options.db ?? true;
  let boot: Awaited<ReturnType<typeof bootAppFromRoot>> | undefined;
  try {
    boot = await bootAppFromRoot({
      root: cwd,
      name: options.name ?? "test",
      mountModelRoutes: useDb,
      configureDb: false,
      ...(options.services !== undefined ? { services: options.services } : {}),
      ...(options.state !== undefined ? { state: options.state } : {}),
      ...(options.decorate !== undefined ? { decorate: options.decorate } : {}),
      ...(options.resolve !== undefined ? { resolve: options.resolve } : {}),
      ...(options.extraControllers !== undefined
        ? { extraControllers: options.extraControllers }
        : {}),
      ...(options.clientScript !== undefined
        ? { clientScript: options.clientScript }
        : {}),
      ...(options.extraScripts !== undefined
        ? { extraScripts: options.extraScripts }
        : {}),
    });
    const ctx: WithAppContext = {
      server: boot.server,
      handler: (request: Request) => boot!.server.handle(request),
      http: createHttpHelpers(
        (request: Request) => boot!.server.handle(request),
        options.baseUrl ?? "http://localhost"
      ),
      client: await createTestClient(boot.server, {
        root: cwd,
        ...(options.routes !== undefined ? { routes: options.routes } : {}),
        ...(options.baseUrl !== undefined ? { baseUrl: options.baseUrl } : {}),
      }),
      registry: boot.registry,
      config: boot.config,
      manifest: boot.manifest,
    };
    if (useDb) {
      await setupTestDb(boot.models);
    }
    activeContext = ctx;
    return await fn(ctx);
  } finally {
    if (boot !== undefined) {
      await teardown(boot.server);
    }
    activeContext = undefined;
    active = false;
  }
}
