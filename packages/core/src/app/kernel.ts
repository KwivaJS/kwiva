// Kernel — one additive composition entry point. Loads config, applies the
// host-provided section initializer, discovers units, instantiates services,
// and returns an ownership-based disposer. Core stays dependency-free: all
// package-specific initialization is injected by the host runtime.

import type { ConfigDefinition } from "../config/define-config";
import { createAppContext } from "../context/context";
import type { AppContext } from "../context/context";
import { createLogger, type Logger } from "../logger/logger";
import { loadConfig } from "../config/loader";

import { assembleApp } from "./assemble";
import type { AppDefinition, Resolver } from "./define-app";
import type { ServiceFactory } from "./define-service";
import { instantiateServices } from "./define-service";
import type { UnitRegistry } from "./discover";

export interface KernelOptions {
  /** App definition (additive arrays + declared state/decorate/resolve/macros). */
  readonly app?: AppDefinition;
  /** App root (default `process.cwd()`). */
  readonly root?: string;
  /** Environment for config overrides. */
  readonly env?: Record<string, string | undefined>;
  /** Logger (default: error-level kernel logger). */
  readonly logger?: Logger;
  /** Explicit service factories, overriding discovered ones by name. */
  readonly services?: Record<string, ServiceFactory>;
  /** Additional bags forwarded to the app context. */
  readonly state?: Record<string, unknown>;
  readonly decorate?: Record<string, unknown>;
  readonly resolve?: Record<string, unknown>;
  /** Validate/apply config sections (injected by the host runtime). */
  readonly applyConfigSections?: (config: ConfigDefinition) => void;
  /** Cleanup callbacks run in reverse order by `dispose()`. */
  readonly disposers?: ReadonlyArray<() => void | Promise<void>>;
}

/** A composed kernel, ready to hand to `@kwiva/http`'s `bootApp`. */
export interface Kernel {
  readonly appCtx: AppContext;
  readonly registry: UnitRegistry;
  readonly config: ConfigDefinition;
  readonly services: Record<string, unknown>;
  readonly macros: Record<string, unknown>;
  dispose(): Promise<void>;
}

/** Compose the app kernel once. Does not create or start a server. */
export async function createKernel(
  options: KernelOptions = {}
): Promise<Kernel> {
  const root = options.root ?? process.cwd();
  const env =
    options.env ?? (process.env as Record<string, string | undefined>);
  const config = await loadConfig("src/config", root, env);
  options.applyConfigSections?.(config);

  const app = options.app ?? { name: "app" };
  const registry = await assembleApp(app, root);
  const logger = options.logger ?? createLogger({ level: "error" });
  const appCtx = createAppContext(
    config,
    {},
    { ...(app.state ?? {}), ...(options.state ?? {}) },
    { ...(app.decorate ?? {}), ...(options.decorate ?? {}) },
    {
      ...resolverRecord(app.resolve),
      ...(options.resolve ?? {}),
    },
    logger
  );

  const factories: Record<string, ServiceFactory> = {};
  for (const unit of registry.services) {
    factories[unit.name] = unit.unit as ServiceFactory;
  }
  for (const [name, factory] of Object.entries(options.services ?? {})) {
    factories[name] = factory;
  }
  const services = instantiateServices(factories, appCtx);
  Object.assign(appCtx.services, services);

  return {
    appCtx,
    registry,
    config,
    services,
    macros: app.macros ?? {},
    async dispose(): Promise<void> {
      for (const dispose of [...(options.disposers ?? [])].reverse()) {
        await dispose();
      }
    },
  };
}

/** Convert the declared `[name, resolver]` pairs into a context bag. */
function resolverRecord(
  entries: ReadonlyArray<[string, Resolver]> | undefined
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [name, resolver] of entries ?? []) out[name] = resolver;
  return out;
}
