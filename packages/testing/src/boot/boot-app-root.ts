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
  type ConfigDefinition,
  type Kernel,
  type Logger,
  type UnitRegistry,
} from "@kwiva/core";
import { configureDatabase, registeredModels, boundOf } from "@kwiva/data";
import {
  bootApp,
  createServer,
  type AppServer,
  type Controller,
  type ManifestEntry,
  type Middleware,
  type OpenAPIOptions,
} from "@kwiva/http";
import { policiesFromModules, registerPolicies } from "@kwiva/auth";
import { pagesFromRegistry, type AssetManifest } from "@kwiva/ui";
import { createPagesController, discoverLayouts } from "@kwiva/ui/server";

import { applyConfigSections } from "./config-sections";

/** Options for `bootAppFromRoot`. */
export interface BootAppRootOptions {
  /** App root (default `process.cwd()`). */
  root?: string;
  /** App name carried into assembly (default `"test"`). */
  name?: string;
  /** Server port to create with (default `0`, free). */
  port?: number;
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
  openAPI?: OpenAPIOptions;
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
}

function isControllerLike(unit: unknown): boolean {
  return (
    typeof unit === "object" &&
    unit !== null &&
    Array.isArray((unit as { routes?: unknown }).routes)
  );
}

const modelsByRoot = new Map<string, Array<{ name: string; model: object }>>();

/** Snapshot the app's self-registered models (discovery imports once). */
function discoveredModels(
  root: string
): Array<{ name: string; model: object }> {
  const live = registeredModels().map((model) => ({
    name: boundOf(model)?.name ?? "",
    model,
  }));
  if (live.length > 0) {
    modelsByRoot.set(root, live);
    return live;
  }
  // Module cache: a later boot re-imports nothing, so reuse the snapshot.
  return modelsByRoot.get(root) ?? [];
}

function configureDatabaseFromConfig(
  config: ConfigDefinition,
  options: BootAppRootOptions
): void {
  if (options.configureDb === false) return;
  const section = config["database"];
  if (typeof section !== "object" || section === null) return;
  configureDatabase(section as Parameters<typeof configureDatabase>[0]);
}

/** Build the pages controller from discovered page units and layouts. */
async function pagesControllerFor(
  registry: UnitRegistry,
  root: string,
  options: BootAppRootOptions
): Promise<{ controller: Controller; count: number }> {
  const discovered = pagesFromRegistry(
    registry.pages.map((unit) => ({
      name: unit.name,
      source: unit.source,
      unit: unit.unit,
      ...(unit.route !== undefined ? { route: unit.route } : {}),
    }))
  );
  // Page modules stay isomorphic; server-only middleware is attached to the
  // discovered page entry here, ahead of the renderer's middleware pass.
  const pages =
    options.pageMiddleware === undefined
      ? discovered
      : discovered.map((entry) => {
          const injected = options.pageMiddleware?.(entry.pattern);
          return injected === undefined || injected.length === 0
            ? entry
            : {
                ...entry,
                page: {
                  ...entry.page,
                  middleware: [...injected, ...entry.page.middleware],
                },
              };
        });
  const layouts = await discoverLayouts(root);
  return {
    controller: createPagesController(pages, {
      layouts,
      clientScript: options.clientScript ?? "/__kwiva/client.js",
      ...(options.extraScripts !== undefined
        ? { extraScripts: options.extraScripts }
        : {}),
      ...(options.assets !== undefined ? { assets: options.assets } : {}),
    }),
    count: pages.length,
  };
}

/**
 * Compose through the shared kernel, configure the database when the section
 * exists, register policies, mount controllers + pages + WS routes, and
 * return the unlistened server handle. Never calls `listen` — callers
 * decide (`server.start(port)` for dev, `server.handle(req)` in tests).
 */
export async function bootAppFromRoot(
  options: BootAppRootOptions = {}
): Promise<BootedRoot> {
  const root = options.root ?? process.cwd();
  const logger = options.logger ?? createLogger({ level: "info" });
  const port = options.port ?? 0;
  const env = process.env as Record<string, string | undefined>;

  const kernel = await createKernel({
    app: { name: options.name ?? "test" },
    root,
    env,
    logger,
    applyConfigSections,
    ...(options.state !== undefined ? { state: options.state } : {}),
    ...(options.decorate !== undefined ? { decorate: options.decorate } : {}),
    ...(options.resolve !== undefined ? { resolve: options.resolve } : {}),
  });
  const { config, registry, appCtx } = kernel;
  Object.assign(appCtx.services, options.services ?? {});
  configureDatabaseFromConfig(config, options);

  const controllers = registry.controllers.filter((unit) =>
    isControllerLike(unit.unit)
  );
  const { policies } = policiesFromModules(
    registry.policies.map((unit) => ({ [unit.name]: unit.unit }))
  );
  registerPolicies(policies);
  const { controller: pagesController, count: pageCount } =
    await pagesControllerFor(registry, root, options);

  const server: AppServer = createServer({ port });
  const models =
    options.models ??
    (options.mountModelRoutes === true
      ? registry.models.map((unit) => unit.unit as object)
      : undefined);
  const manifest = bootApp(server, {
    appCtx,
    macros: kernel.macros as never,
    controllers: [
      ...controllers.map((unit) => ({
        name: unit.name,
        controller: unit.unit as Controller,
      })),
      { name: "PagesController", controller: pagesController },
      ...(options.extraControllers ?? []),
    ],
    ...(models !== undefined ? { models } : {}),
    ...(options.enforceAutoRestPermissions !== undefined
      ? { enforceAutoRestPermissions: options.enforceAutoRestPermissions }
      : {}),
    ...(options.openAPI !== undefined ? { openAPI: options.openAPI } : {}),
  });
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
    },
    kernel,
  };
}
