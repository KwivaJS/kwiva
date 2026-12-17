// Composition root — config, database, policy registry, transports, the
// discovered units, and boot. App code imports only `@kwivajs/*`.
//
// `createTodoServer` registers everything but does not listen (tests drive
// requests through `server.handle`); `startTodoServer` binds a port for the
// dev entry (`bun src/bootstrap/server.ts`).

import {
  assembleApp,
  createAppContext,
  createLogger,
  instantiateServices,
  loadConfig,
  type ConfigDefinition,
  type ServiceFactory,
} from "@kwivajs/core";
import { configureDatabase, migrate, resetRegistry } from "@kwivajs/data";
import {
  installEventBus,
  mountEventUnits,
  setEventsConfig,
  validateEventsConfig,
} from "@kwivajs/events";
import {
  bootApp,
  createServer,
  defineController,
  type AppServer,
  type Controller,
  type Middleware,
} from "@kwivajs/http";
import { MemoryTransport, resetTransport, setTransport } from "@kwivajs/mail";
import {
  createAuthRuntime,
  registerPolicies,
  resetDefaultRegistry,
  validateAuthConfig,
  type AuthRuntime,
  type AuthInstance,
} from "@kwivajs/auth";
import { validateJobsConfig } from "@kwivajs/jobs";
import { pagesFromRegistry, renderPage } from "@kwivajs/ui";
import type { DiscoveredLayout, DiscoveredPage } from "@kwivajs/ui";
import { discoverLayouts } from "@kwivajs/ui/server";
import { fileURLToPath } from "node:url";

import { app } from "./app";
import { Todo } from "../app/models/todo";
import { migrations } from "../database/migrations";
import { TodoPolicy } from "../app/policies/todo-policy";
import { EnsureAuthenticatedMiddleware } from "../app/http/middleware/ensure-authenticated";
import { LoadSessionMiddleware } from "../app/http/middleware/load-session";
import { GuestOnly } from "../app/auth/middleware";
/** The example root (this file lives at `<root>/src/bootstrap/server.ts`). */
export const APP_ROOT = fileURLToPath(new URL("../../", import.meta.url));

export interface TodoServer {
  server: AppServer;
  transport: MemoryTransport;
  config: ConfigDefinition;
  runtime?: AuthRuntime;
}

export interface TodoServerOptions {
  /** PGLite persistence directory. Omit for in-memory (tests). */
  dataDir?: string;
  /** Pre-built config (tests); otherwise loaded from `src/config`. */
  config?: ConfigDefinition;
  /** Pre-built BA instance (tests); otherwise created from config. */
  authInstance?: AuthInstance;
}

function isControllerLike(unit: unknown): unit is Controller {
  return (
    typeof unit === "object" &&
    unit !== null &&
    Array.isArray((unit as { routes?: unknown }).routes)
  );
}

// Auth for pages is injected HERE, at boot, rather than declared with
// `middleware` on each `definePage` (the documented shape). A page module is
// part of the browser bundle, so importing `@kwivajs/auth` from it would pull
// `node:crypto` (and `@kwivajs/data`'s `bun:sql`) into the browser build.
// Server-side boot owns middleware instead; the page stays isomorphic.
const PROTECTED_PAGE_PATTERNS = new Set(["/account", "/todos/:id"]);
const GUEST_PAGE_PATTERNS = new Set(["/login"]);

function pageMiddlewareFor(pattern: string): Middleware[] {
  if (PROTECTED_PAGE_PATTERNS.has(pattern)) {
    return [EnsureAuthenticatedMiddleware];
  }
  if (GUEST_PAGE_PATTERNS.has(pattern)) return [GuestOnly];
  // Public pages still resolve a session when one is present (`/` greets a
  // signed-in visitor) without gating anonymous access.
  return [LoadSessionMiddleware];
}

function createAppPagesController(
  pages: ReadonlyArray<DiscoveredPage>,
  layouts: ReadonlyArray<DiscoveredLayout>
): Controller {
  return defineController({
    routes: (api) => {
      for (const entry of pages) {
        api.get(entry.pattern, {
          middleware: pageMiddlewareFor(entry.pattern),
          handler: (ctx) =>
            renderPage(entry.page, ctx, { layouts, pattern: entry.pattern }),
        });
      }
    },
  });
}

async function loadAppConfig(): Promise<ConfigDefinition> {
  return loadConfig("src/config", APP_ROOT, process.env, {
    auth: validateAuthConfig,
    jobs: validateJobsConfig,
    events: validateEventsConfig,
  });
}

/** Boot the todo app (registered, not listening). */
export async function createTodoServer(
  options: TodoServerOptions = {}
): Promise<TodoServer> {
  resetRegistry();
  resetTransport();
  resetDefaultRegistry();

  configureDatabase({
    driver: "pglite",
    ...(options.dataDir !== undefined ? { dataDir: options.dataDir } : {}),
  });
  await migrate(migrations);

  const transport = new MemoryTransport();
  setTransport(transport);

  const config = options.config ?? (await loadAppConfig());
  if (config["events"] !== undefined) {
    setEventsConfig(validateEventsConfig(config["events"]));
  }
  installEventBus();
  const logger = createLogger({ level: "error" });
  const appCtx = createAppContext(
    config,
    {},
    { started: true },
    {},
    {},
    logger
  );

  // Discover units from the default folders, then instantiate services with
  // the now-live app context.
  const registry = await assembleApp(app, APP_ROOT);
  await mountEventUnits(registry, appCtx, APP_ROOT);
  const factories: Record<string, ServiceFactory> = {};
  for (const unit of registry.services) {
    factories[unit.name] = unit.unit as ServiceFactory;
  }
  Object.assign(appCtx.services, instantiateServices(factories, appCtx));

  // Policies: `TodoPolicy` answers `todos.*` (plural-tolerant segment).
  registerPolicies({ todo: TodoPolicy });

  const pages = pagesFromRegistry(
    registry.pages.map((unit) => ({
      name: unit.name,
      source: unit.source,
      unit: unit.unit,
      ...(unit.route !== undefined ? { route: unit.route } : {}),
    }))
  );
  const layouts = await discoverLayouts(APP_ROOT);

  const controllers: Array<{ name: string; controller: Controller }> = [
    ...registry.controllers
      .filter((unit) => isControllerLike(unit.unit))
      .map((unit) => ({
        name: unit.name,
        controller: unit.unit as Controller,
      })),
    {
      name: "PagesController",
      controller: createAppPagesController(pages, layouts),
    },
  ];

  const server = createServer({ port: 0 });
  bootApp(server, {
    appCtx,
    controllers,
    models: [Todo as unknown as object],
    openAPI: {
      title: "Todo M4–M7",
      version: "0.0.1",
      description:
        "Kwiva M4–M7 example: SSR + typed navigation, auth, jobs, and events.",
      scalar: { withDefaultFonts: false },
    },
  });

  const authSection = config["auth"];
  let runtime: AuthRuntime | undefined;
  if (authSection !== undefined) {
    validateAuthConfig(authSection);
    runtime = createAuthRuntime({
      config: authSection,
      ...(options.authInstance !== undefined
        ? { instance: options.authInstance }
        : {}),
    });
    runtime.install(appCtx, server);
  }

  return {
    server,
    transport,
    config,
    ...(runtime !== undefined ? { runtime } : {}),
  };
}

/** Boot and listen (dev entry: `bun src/bootstrap/server.ts`). */
export async function startTodoServer(
  port = 3000,
  options: TodoServerOptions = { dataDir: "./var/pgdata" }
): Promise<TodoServer> {
  const booted = await createTodoServer(options);
  await booted.server.start(port);
  return booted;
}

if (import.meta.main) {
  const booted = await startTodoServer(3000);
  console.debug("todo-app-m4-m7 listening on port", booted.server.port);
  const stop = (): void => {
    void booted.server.shutdown().then(() => process.exit(0));
  };
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
}
