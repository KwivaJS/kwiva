// Shared boot seam — assemble `src/` into a running (unlistened) HTTP server.
//
// One source of truth for boot orchestration (ADR-0024): `kwiva dev`
// (`@kwiva/cli`) and `withApp` (`@kwiva/testing`) both call
// `bootAppFromRoot`; the only difference is listen vs in-process handle.
// This subpath exists because the glue needs every package above the
// kernel (core+data+http+auth+ui+client+...) and no other package could
// host it without a graph cycle (http→ui cycles; core is the root).

import {
  createKernel,
  createLogger,
  loadAppDefinition,
  type AppDefinition,
  type ConfigDefinition,
  type Kernel,
  type Logger,
  type Resolver,
  type UnitRegistry,
} from "@kwiva/core";
import {
  closeDatabase,
  configureDatabase,
  getKysely,
  registeredModels,
  boundOf,
} from "@kwiva/data";
import { disposeEventBus, mountEventUnits } from "@kwiva/events";
import {
  bootApp,
  createServer,
  type AppServer,
  type Controller,
  type ManifestEntry,
  type Middleware,
  type OpenAPIOptions,
  type ServerLimits,
  resolveServerLimits,
  setServerConfig,
  validateServerConfig,
} from "@kwiva/http";
import { policiesFromModules, registerPolicies } from "@kwiva/auth";
import type { AssetManifest } from "@kwiva/ui";

import { applyConfigSections } from "./config-sections";
import { resetBootGlobals } from "./global-resets";
import { pagesControllerFor } from "./pages";
import { configureServerQueryClient } from "./query-client";

/** Options for `bootAppFromRoot`. */
export interface BootAppRootOptions {
  /** App root (default `process.cwd()`). */
  root?: string;
  /** App name carried into assembly (default `"test"`). */
  name?: string;
  /**
   * App definition. Omitted loads `bootstrap/app.ts` when present (so
   * additive registrations and modules reach assembly); `false` keeps the
   * legacy name-only definition.
   */
  app?: AppDefinition | false;
  /** Server port to create with (default `0`, free). */
  port?: number;
  /** Explicit Bun.serve limits overriding `src/config/server.ts`. */
  serverLimits?: ServerLimits;
  /** Service bag for the app context. */
  services?: Record<string, unknown>;
  /** State bag for the app context. */
  state?: Record<string, unknown>;
  /** Decorations for the app context. */
  decorate?: Record<string, unknown>;
  /** Extra resolvers for the app context. */
  resolve?: Record<string, unknown>;
  /** Client script URL for page rendering (default `"/__kwiva/client.js"`). */
  clientScript?: string;
  /** Extra scripts injected into page rendering. */
  extraScripts?: string[];
  /** Build asset manifest (entry script + CSS) forwarded to the renderer. */
  assets?: AssetManifest;
  /** Controllers mounted after the discovered ones (e.g. dev assets). */
  extraControllers?: Array<{ name: string; controller: Controller }>;
  /** Mount auto-exposed REST routes for the discovered models. */
  mountModelRoutes?: boolean;
  /**
   * Configure the database from the app's config section (default `true`).
   * `withApp` passes `false` — its own `setupTestDb` owns the DB lifecycle,
   * so booting must not open a second PGLite instance first.
   */
  configureDb?: boolean;
  /** Models for auto-exposed REST routes (dev passes none). */
  models?: object[];
  /** Logger for the app context (default: info-level core logger). */
  logger?: Logger;
  /** Add `{plural}.{action}` abilities to generated model routes. */
  enforceAutoRestPermissions?: boolean;
  /** OpenAPI/Scalar docs mounted by `bootApp`. */
  /** OpenAPI docs. `false`/`{enabled:false}` disables; falls back to `src/config/openapi.ts`. */
  openAPI?: boolean | OpenAPIOptions;
  /**
   * Server-only middleware injected into page routes at boot. Page modules
   * stay isomorphic (no auth/data engine imports); protected patterns get
   * their middleware here, keyed by the discovered page pattern.
   */
  pageMiddleware?: (pattern: string) => Middleware[] | undefined;
}

/** A booted, unlistened app. */
export interface BootedRoot {
  /** The HTTP server (call `handle(req)` in tests, `start()` in dev). */
  readonly server: AppServer;
  /** The assembled unit registry (`@kwiva/core` discovery). */
  readonly registry: UnitRegistry;
  /** The loaded config (`src/config/*.ts`). */
  readonly config: ConfigDefinition;
  /** The route manifest returned by `bootApp`. */
  readonly manifest: ManifestEntry[];
  /** Discovered models self-registered during unit import (`{ name, model }`). */
  readonly models: Array<{ name: string; model: object }>;
  /** Discovered unit counts (`controllers`/`pages`/`policies`). */
  readonly appUnits: Record<string, number>;
  /** The composed kernel (services instantiated, ownership-based dispose). */
  readonly kernel: Kernel;
  /**
   * Coordinated shutdown: drain pending waitUntil tasks, stop the server,
   * dispose the kernel (reverse order), then close the app-owned database.
   */
  shutdown(): Promise<void>;
}

function isControllerLike(unit: unknown): boolean {
  return (
    typeof unit === "object" &&
    unit !== null &&
    Array.isArray((unit as { routes?: unknown }).routes)
  );
}

/**
 * Bounded snapshot of self-registered models per app root. Discovery imports
 * once per process (module cache), so later boots of the same root reuse the
 * snapshot; the cap keeps the process-global map from growing without limit.
 */
const MODELS_CACHE_LIMIT = 32;
const modelsByRoot = new Map<string, Array<{ name: string; model: object }>>();

function rememberModels(
  root: string,
  models: Array<{ name: string; model: object }>
): void {
  // Re-insert so the entry becomes the most recently used.
  modelsByRoot.delete(root);
  modelsByRoot.set(root, models);
  while (modelsByRoot.size > MODELS_CACHE_LIMIT) {
    const oldest = modelsByRoot.keys().next().value;
    if (oldest === undefined) break;
    modelsByRoot.delete(oldest);
  }
}

/** Snapshot the app's self-registered models (discovery imports once). */
function discoveredModels(
  root: string
): Array<{ name: string; model: object }> {
  const live = registeredModels().map((model) => ({
    name: boundOf(model)?.name ?? "",
    model,
  }));
  if (live.length > 0) {
    rememberModels(root, live);
    return live;
  }
  // Module cache: a later boot re-imports nothing, so reuse the snapshot.
  return modelsByRoot.get(root) ?? [];
}

function configureDatabaseFromConfig(
  config: ConfigDefinition,
  options: BootAppRootOptions
): ReturnType<typeof getKysely> | undefined {
  if (options.configureDb === false) return undefined;
  const section = config["database"];
  if (typeof section !== "object" || section === null) return undefined;
  configureDatabase(section as Parameters<typeof configureDatabase>[0]);
  return getKysely();
}

/**
 * Compose through the shared kernel, configure the database when the section
 * exists, register policies, mount controllers + pages + WS routes, and
 * return the unlistened server handle. Never calls `listen` — callers
 * decide (`server.start(port)` for dev, `server.handle(req)` in tests).
 */
/**
 * Effective OpenAPI option. Explicit `options.openAPI` wins; otherwise a
 * `src/config/openapi.ts` section is read (`enabled`, `title`, `path`, …).
 * Returns `undefined` when neither is set so `bootApp` keeps its default.
 */
function openApiOption(
  explicit: boolean | OpenAPIOptions | undefined,
  config: ConfigDefinition
): boolean | OpenAPIOptions | undefined {
  if (explicit !== undefined) return explicit;
  const section = config["openapi"];
  if (section === undefined) return undefined;
  if (section === false || section === true) return section;
  if (typeof section === "object") return section as OpenAPIOptions;
  return undefined;
}

/**
 * Build the coordinated shutdown callback for one booted app. Every step runs
 * even when an earlier one throws (a failed kernel dispose must not leak the
 * database); the first failure is rethrown afterwards.
 */
export function makeShutdown(
  server: AppServer,
  kernel: Kernel,
  appCtx: { database?: { destroy?(): Promise<void> } }
): () => Promise<void> {
  return async () => {
    const errors: unknown[] = [];
    const attempt = async (run: () => void | Promise<void>): Promise<void> => {
      try {
        await run();
      } catch (error) {
        errors.push(error);
      }
    };
    await attempt(() => server.shutdown());
    await attempt(() => kernel.dispose());
    await attempt(async () => {
      if (appCtx.database?.destroy !== undefined)
        await appCtx.database.destroy();
      else await closeDatabase();
    });
    const first = errors[0];
    if (first !== undefined) throw first;
  };
}

/** Models for auto-exposed REST routes (explicit list wins). */
function modelsFor(
  options: BootAppRootOptions,
  registry: UnitRegistry
): object[] | undefined {
  return (
    options.models ??
    (options.mountModelRoutes === true
      ? registry.models.map((unit) => unit.unit as object)
      : undefined)
  );
}

/** Mount discovered controllers, pages, models and OpenAPI docs. */
function mountApp(
  server: AppServer,
  kernel: Kernel,
  controllers: Array<{ name: string; controller: Controller }>,
  pagesController: Controller,
  options: BootAppRootOptions,
  models: object[] | undefined
): ManifestEntry[] {
  const openAPI = openApiOption(options.openAPI, kernel.config);
  const manifest = bootApp(server, {
    appCtx: kernel.appCtx,
    macros: kernel.macros as never,
    // App-declared resolvers are stored on the app context by the kernel
    // (ADR-0138); the shared boot seam must forward them to every transport.
    resolvers: Object.entries(kernel.appCtx.resolve) as Array<
      [string, Resolver]
    >,
    controllers: [
      ...controllers,
      { name: "PagesController", controller: pagesController },
      ...(options.extraControllers ?? []),
    ],
    ...(models !== undefined ? { models } : {}),
    ...(options.enforceAutoRestPermissions !== undefined
      ? { enforceAutoRestPermissions: options.enforceAutoRestPermissions }
      : {}),
    ...(openAPI !== undefined ? { openAPI } : {}),
  });
  // Server-side query hooks discovered during SSR call routes in-process
  // through the client singleton; `createTestClient` may reconfigure it.
  configureServerQueryClient(server, manifest);
  return manifest;
}

/** Resolve the app definition: explicit, legacy name-only, or bootstrap/app.ts. */
async function resolveAppDefinition(
  options: BootAppRootOptions,
  root: string
): Promise<AppDefinition> {
  if (options.app === false) return { name: options.name ?? "test" };
  if (options.app !== undefined) return options.app;
  const loaded = await loadAppDefinition(root, options.name ?? "test");
  return options.name === undefined
    ? loaded
    : { ...loaded, name: options.name };
}

export async function bootAppFromRoot(
  options: BootAppRootOptions = {}
): Promise<BootedRoot> {
  const root = options.root ?? process.cwd();
  const logger = options.logger ?? createLogger({ level: "info" });
  const port = options.port ?? 0;
  const env = process.env as Record<string, string | undefined>;
  const app = await resolveAppDefinition(options, root);
  let kernel: Kernel | undefined;
  let server: AppServer | undefined;
  try {
    kernel = await createKernel({
      app,
      root,
      env,
      logger,
      applyConfigSections,
      mountUnits: mountEventUnits,
      // Reverse order at dispose: dispose the bus, then reset every other
      // process-global the boot touched (config singletons, engines, …).
      disposers: [resetBootGlobals, disposeEventBus],
      ...(options.state !== undefined ? { state: options.state } : {}),
      ...(options.decorate !== undefined ? { decorate: options.decorate } : {}),
      ...(options.resolve !== undefined ? { resolve: options.resolve } : {}),
    });
    const { config, registry, appCtx } = kernel;
    Object.assign(appCtx.services, options.services ?? {});
    const configured = configureDatabaseFromConfig(config, options);
    if (configured !== undefined) {
      (appCtx as { database?: unknown }).database = configured;
    }
    const controllers = registry.controllers
      .filter((unit) => isControllerLike(unit.unit))
      .map((unit) => ({
        name: unit.name,
        controller: unit.unit as Controller,
      }));
    const { policies } = policiesFromModules(
      registry.policies.map((unit) => ({ [unit.name]: unit.unit }))
    );
    registerPolicies(policies);
    const { controller: pagesController, count: pageCount } =
      await pagesControllerFor(registry, root, options);
    const serverConfig = validateServerConfig(config["server"]);
    setServerConfig(serverConfig);
    server = createServer({
      port,
      ...resolveServerLimits(serverConfig),
      ...options.serverLimits,
    });
    const models = modelsFor(options, registry);
    const manifest = mountApp(
      server,
      kernel,
      controllers,
      pagesController,
      options,
      models
    );
    return {
      server,
      registry,
      config,
      manifest,
      models: discoveredModels(root),
      appUnits: {
        controllers: controllers.length,
        pages: pageCount,
        policies: Object.keys(policies).length,
        modules: kernel.modules.length,
      },
      kernel,
      shutdown: makeShutdown(server, kernel, appCtx),
    };
  } catch (error) {
    if (server !== undefined) await server.shutdown().catch(() => undefined);
    if (kernel !== undefined) await kernel.dispose().catch(() => undefined);
    // A throw during config application can precede the kernel: reset any
    // process-global that was already installed, then release the database
    // (unconditionally: `configureDatabase` may have thrown halfway through).
    await resetBootGlobals().catch(() => undefined);
    await closeDatabase().catch(() => undefined);
    throw error;
  }
}
