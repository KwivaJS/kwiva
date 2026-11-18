// Shared boot seam — assemble `src/` into a running (unlistened) HTTP server.
//
// One source of truth for boot orchestration (ADR-0024): `kwiva dev`
// (`@kwiva/cli`) and `withApp` (`@kwiva/testing`) both call
// `bootAppFromRoot`; the only difference is listen vs in-process handle.
// This subpath exists because the glue needs every package above the
// kernel (core+data+http+auth+ui+client+...) and no other package could
// host it without a graph cycle (http→ui cycles; core is the root).

import {
  assembleApp,
  createAppContext,
  createLogger,
  loadConfig,
  type AppContext,
  type ConfigDefinition,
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
} from "@kwiva/http";
import {
  policiesFromModules,
  registerPolicies,
  validateAuthConfig,
} from "@kwiva/auth";
import { validateClientConfig } from "@kwiva/client";
import { setEventsConfig, validateEventsConfig } from "@kwiva/events";
import { validateJobsConfig } from "@kwiva/jobs";
import { setMailConfig, validateMailConfig } from "@kwiva/mail";
import { pagesFromRegistry } from "@kwiva/ui";
import { createPagesController, discoverLayouts } from "@kwiva/ui/server";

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
}

function isControllerLike(unit: unknown): boolean {
  return (
    typeof unit === "object" &&
    unit !== null &&
    Array.isArray((unit as { routes?: unknown }).routes)
  );
}

/** Validate the known config sections and apply the process-wide ones. */
function applyConfigSections(config: ConfigDefinition): void {
  const auth = config["auth"];
  if (auth !== undefined) validateAuthConfig(auth);
  const jobs = config["jobs"];
  if (jobs !== undefined) validateJobsConfig(jobs);
  const client = config["client"];
  if (client !== undefined) validateClientConfig(client);
  const mail = config["mail"];
  if (mail !== undefined) setMailConfig(validateMailConfig(mail));
  const events = config["events"];
  if (events !== undefined) setEventsConfig(validateEventsConfig(events));
}

/** Load `src/config/*.ts`, validate, and apply (single home for wiring). */
async function loadAppConfig(
  root: string,
  env: Record<string, string | undefined>
): Promise<ConfigDefinition> {
  const config = await loadConfig("src/config", root, env);
  applyConfigSections(config);
  return config;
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

/** Build the app context, overriding only the bags callers pass. */
function buildAppContext(
  config: ConfigDefinition,
  options: BootAppRootOptions,
  logger: Logger
): AppContext {
  return createAppContext(
    config as never,
    options.services ?? {},
    options.state ?? {},
    options.decorate ?? {},
    options.resolve ?? {},
    logger
  );
}

/**
 * Assemble `src/` under `root`, configure the database when the section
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

  const config = await loadAppConfig(root, env);
  if (
    options.configureDb !== false &&
    typeof config["database"] === "object" &&
    config["database"] !== null
  ) {
    configureDatabase(
      config["database"] as Parameters<typeof configureDatabase>[0]
    );
  }

  const registry = await assembleApp({ name: options.name ?? "test" }, root);
  const controllers = registry.controllers.filter((unit) =>
    isControllerLike(unit.unit)
  );
  const { policies } = policiesFromModules(
    registry.policies.map((unit) => ({ [unit.name]: unit.unit }))
  );
  registerPolicies(policies);

  const pages = pagesFromRegistry(
    registry.pages.map((unit) => ({
      name: unit.name,
      source: unit.source,
      unit: unit.unit,
      ...(unit.route !== undefined ? { route: unit.route } : {}),
    }))
  );
  const layouts = await discoverLayouts(root);
  const pagesController = createPagesController(pages, {
    layouts,
    clientScript: options.clientScript ?? "/__kwiva/client.js",
    ...(options.extraScripts !== undefined
      ? { extraScripts: options.extraScripts }
      : {}),
  });

  const appCtx = buildAppContext(config, options, logger);
  const server: AppServer = createServer({ port });
  const models =
    options.models ??
    (options.mountModelRoutes === true
      ? registry.models.map((unit) => unit.unit as object)
      : undefined);
  const manifest = bootApp(server, {
    appCtx,
    controllers: [
      ...controllers.map((unit) => ({
        name: unit.name,
        controller: unit.unit as Controller,
      })),
      { name: "PagesController", controller: pagesController },
      ...(options.extraControllers ?? []),
    ],
    ...(models !== undefined ? { models } : {}),
  });
  return {
    server,
    registry,
    config,
    manifest,
    models: discoveredModels(root),
    appUnits: {
      controllers: controllers.length,
      pages: pages.length,
      policies: Object.keys(policies).length,
    },
  };
}
