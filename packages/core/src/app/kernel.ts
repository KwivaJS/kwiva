// Kernel — the composition entry point, now backed by the Wave 2 app runtime.
//
// `createKernel` keeps its public `Kernel` shape but delegates boot, lifecycle
// and disposal to `createApp`. Config loading, module discovery and the app
// context are owned by the app instance; this file adds the legacy extras
// (section initializers, module config, eager service factories, unit mounts).

import type { ConfigDefinition } from "../config/define-config";
import type { AppContext, ServiceBag } from "../context/context";
import type { Logger } from "../logger/logger";

import { createApp } from "./app";
import type { AppDefinition } from "./define-app";
import { bindServiceName, type ServiceFactory } from "./define-service";
import { instantiateServices } from "./define-service";
import type { UnitRegistry } from "./discover";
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
   * the host runtime, e.g. `@kwivajs/events` attaches discovered listeners).
   */
  readonly mountUnits?: (
    registry: UnitRegistry,
    ctx: AppContext,
    root: string
  ) => void | Promise<void>;
  /** Cleanup callbacks run in reverse order by `dispose()`. */
  readonly disposers?: ReadonlyArray<() => void | Promise<void>>;
}

/** A composed kernel, ready to hand to `@kwivajs/http`'s `bootApp`. */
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
  const app = createApp<S>(options.app ?? { name: "app" }, {
    root,
    env,
    ...(options.logger === undefined ? {} : { logger: options.logger }),
    ...(options.disposers === undefined
      ? {}
      : { disposers: options.disposers }),
  });

  try {
    await app.boot();
    options.applyConfigSections?.(app.config);
    await applyModuleConfigs(
      app.config,
      app.modules.filter((scope) => !scope.source.startsWith("<")),
      root,
      env
    );
    Object.assign(app.appCtx.state, options.state ?? {});
    Object.assign(app.appCtx.decorate, options.decorate ?? {});
    Object.assign(app.appCtx.resolve, options.resolve ?? {});

    const factories: Record<string, ServiceFactory> = {};
    for (const unit of app.registry.services) {
      factories[unit.name] = unit.unit as ServiceFactory;
    }
    for (const [name, factory] of Object.entries(options.services ?? {})) {
      factories[name] = factory as ServiceFactory;
      bindServiceName(factory as ServiceFactory, name);
    }
    const services = instantiateServices(factories, app.appCtx) as S;
    Object.assign(app.appCtx.services, services);

    await options.mountUnits?.(app.registry, app.appCtx, root);

    return {
      appCtx: app.appCtx,
      registry: app.registry,
      config: app.config,
      services,
      macros: app.definition.macros ?? {},
      modules: app.modules,
      async dispose(): Promise<void> {
        const report = await app.close();
        if (report.errors.length > 0) {
          throw new AggregateError(report.errors, "kernel disposal failed");
        }
      },
    };
  } catch (error) {
    await app.close();
    throw error;
  }
}
