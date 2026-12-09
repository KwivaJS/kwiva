// Kernel — one additive composition entry point. Loads config, applies the
// host-provided section initializer, discovers units, instantiates services,
// and returns an ownership-based disposer. Core stays dependency-free: all
// package-specific initialization is injected by the host runtime.

import type { ConfigDefinition } from "../config/define-config";
import { createAppContext } from "../context/context";
import type { AppContext, ServiceBag } from "../context/context";
import { createLogger, type Logger } from "../logger/logger";
import { loadConfig } from "../config/loader";

import { assembleModules } from "./assemble-modules";
import type { AppDefinition, Resolver } from "./define-app";
import { bindServiceName, type ServiceFactory } from "./define-service";
import { instantiateServices } from "./define-service";
import type { UnitRegistry } from "./discover";
import { moduleContextBags } from "./modules/context";
import { applyModuleConfigs } from "./modules/config";
import type { ModuleScope } from "./modules/types";

export interface KernelOptions<S extends ServiceBag = ServiceBag> {
  /** App definition (additive arrays + declared state/decorate/resolve/macros). */
  readonly app?: AppDefinition;
  /** App root (default `process.cwd()`). */
  readonly root?: string;
  /** Environment for config overrides. */
  readonly env?: Record<string, string | undefined>;
  /** Logger (default: error-level kernel logger). */
  readonly logger?: Logger;
  /** Explicit service factories, overriding discovered ones by name. */
  readonly services?: { [K in keyof S]: ServiceFactory<S[K]> };
  /** Additional bags forwarded to the app context. */
  readonly state?: Record<string, unknown>;
  readonly decorate?: Record<string, unknown>;
  readonly resolve?: Record<string, unknown>;
  /** Validate/apply config sections (injected by the host runtime). */
  readonly applyConfigSections?: (config: ConfigDefinition) => void;
  /**
   * Mount discovered work units after the app context is ready (injected by
   * the host runtime, e.g. `@kwiva/events` attaches discovered listeners).
   */
  readonly mountUnits?: (
    registry: UnitRegistry,
    ctx: AppContext,
    root: string
  ) => void | Promise<void>;
  /** Cleanup callbacks run in reverse order by `dispose()`. */
  readonly disposers?: ReadonlyArray<() => void | Promise<void>>;
}

/** A composed kernel, ready to hand to `@kwiva/http`'s `bootApp`. */
export interface Kernel<S extends ServiceBag = ServiceBag> {
  readonly appCtx: AppContext<S>;
  readonly registry: UnitRegistry;
  readonly config: ConfigDefinition;
  readonly services: S;
  readonly macros: Record<string, unknown>;
  /** Enabled feature modules discovered during assembly (ADR-0108). */
  readonly modules: readonly ModuleScope[];
  dispose(): Promise<void>;
}

/** Compose the app kernel once. Does not create or start a server. */
export async function createKernel<S extends ServiceBag = ServiceBag>(
  options: KernelOptions<S> = {}
): Promise<Kernel<S>> {
  const root = options.root ?? process.cwd();
  const env =
    options.env ?? (process.env as Record<string, string | undefined>);
  const config = await loadConfig("src/config", root, env);
  options.applyConfigSections?.(config);

  const app = options.app ?? { name: "app" };
  const assembly = await assembleModules(app, root);
  const registry = assembly.registry;
  await applyModuleConfigs(
    config,
    assembly.modules.filter((scope) => !scope.source.startsWith("<")),
    root,
    env
  );
  const moduleBags = moduleContextBags(assembly.modules);
  const logger = options.logger ?? createLogger({ level: "error" });
  const appCtx = createAppContext<S>(
    config,
    {} as S,
    { ...(app.state ?? {}), ...moduleBags.state, ...(options.state ?? {}) },
    {
      ...(app.decorate ?? {}),
      ...moduleBags.decorate,
      ...(options.decorate ?? {}),
    },
    {
      ...resolverRecord(app.resolve),
      ...resolverRecord(moduleBags.resolve),
      ...(options.resolve ?? {}),
    },
    logger
  );

  const factories: Record<string, ServiceFactory> = {};
  for (const unit of registry.services) {
    factories[unit.name] = unit.unit as ServiceFactory;
  }
  for (const [name, factory] of Object.entries(options.services ?? {})) {
    factories[name] = factory as ServiceFactory;
    bindServiceName(factory as ServiceFactory, name);
  }
  const services = instantiateServices(factories, appCtx) as S;
  Object.assign(appCtx.services, services);

  await options.mountUnits?.(registry, appCtx, root);

  return {
    appCtx,
    registry,
    config,
    services,
    macros: app.macros ?? {},
    modules: assembly.modules,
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
