// @kwivajs/testing — `withApp` test harness (ADR-0024).
//
// Boots the real app in-process through the shared `bootAppFromRoot` seam,
// wires the fresh-PGLite-per-test lifecycle by default (each test file is
// hermetic, per `10-database.md`), hands the test an in-process client,
// and tears down every module-global the boot touched.
// Sequential per file by default: nested `withApp` throws. Pass
// `nesting: "reuse"` to join the active boot instead (ADR-0138/R-11).

import { type RouteMap, type TypedClient } from "@kwivajs/client";
import type { ConfigDefinition, UnitRegistry } from "@kwivajs/core";
import { setupTestDb } from "@kwivajs/data/testing";
import {
  type AppServer,
  type Controller,
  type ManifestEntry,
} from "@kwivajs/http";

import {
  bootAppFromRoot,
  type BootAppRootOptions,
  type BootedRoot,
} from "../boot/boot-app-root";
import { resetBootGlobals } from "../boot/global-resets";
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
  /**
   * Configure the database from the app's `src/config/database.ts` during
   * boot (default `false`; the harness's own `db` lifecycle owns it). Set
   * this with `db: false` when a boot-time runtime (auth, workflows) needs a
   * database before the test body runs.
   */
  configureDb?: boolean;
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

/** The boot seam `withApp` drives; tests can substitute a fake boot. */
export interface WithAppDeps {
  boot(options: BootAppRootOptions): Promise<BootedRoot>;
  setupDb(models: Array<{ name: string; model: object }>): Promise<void>;
}

const defaultDeps: WithAppDeps = {
  boot: (options) => bootAppFromRoot(options),
  setupDb: (models) => setupTestDb(models),
};

/** Map harness options onto the shared boot seam. */
function bootOptions(cwd: string, options: WithAppOptions): BootAppRootOptions {
  return {
    root: cwd,
    name: options.name ?? "test",
    mountModelRoutes: options.db ?? true,
    configureDb: options.configureDb ?? false,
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
  };
}

/** Coordinated shutdown; worst case still resets the process globals. */
async function teardown(boot: BootedRoot): Promise<void> {
  try {
    await boot.shutdown();
  } catch (error) {
    await resetBootGlobals().catch(() => undefined);
    throw error;
  }
}

type Outcome<T> = { ok: true; value: T } | { ok: false; error: unknown };

/**
 * Boot the app in-process, run `fn`, then tear down. Nested `withApp`
 * calls throw (the harness is sequential per test file).
 */
export async function withApp<T>(
  fn: (ctx: WithAppContext) => T | Promise<T>,
  options: WithAppOptions = {}
): Promise<T> {
  return runWithApp(fn, options, defaultDeps);
}

/** `withApp` with an injectable boot seam (unit tests of the lifecycle). */
export async function runWithApp<T>(
  fn: (ctx: WithAppContext) => T | Promise<T>,
  options: WithAppOptions,
  deps: WithAppDeps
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
  let boot: BootedRoot | undefined;
  let outcome: Outcome<T>;
  try {
    const booted = await deps.boot(bootOptions(cwd, options));
    boot = booted;
    const handle = (request: Request): Promise<Response> =>
      booted.server.handle(request);
    // Route map from the booted manifest: the in-process client never needs
    // a generated `route-tree.gen.ts` on disk.
    const manifestRoutes: RouteMap = {};
    for (const entry of booted.manifest) {
      if (entry.routeId === undefined) continue;
      manifestRoutes[entry.routeId] = {
        method: entry.method,
        path: entry.fullPath,
      };
    }
    const ctx: WithAppContext = {
      server: booted.server,
      handler: handle,
      http: createHttpHelpers(handle, options.baseUrl ?? "http://localhost"),
      client: await createTestClient(booted.server, {
        root: cwd,
        routes: options.routes ?? manifestRoutes,
        ...(options.baseUrl !== undefined ? { baseUrl: options.baseUrl } : {}),
      }),
      registry: booted.registry,
      config: booted.config,
      manifest: booted.manifest,
    };
    if (useDb) {
      await deps.setupDb(booted.models);
    }
    activeContext = ctx;
    outcome = { ok: true, value: await fn(ctx) };
  } catch (error) {
    outcome = { ok: false, error };
  }
  let teardownError: unknown;
  try {
    if (boot !== undefined) await teardown(boot);
  } catch (error) {
    teardownError = error;
  } finally {
    // Always release the harness: a teardown throw must not poison later calls.
    activeContext = undefined;
    active = false;
  }
  if (!outcome.ok) throw outcome.error;
  if (teardownError !== undefined) throw teardownError;
  return outcome.value;
}
