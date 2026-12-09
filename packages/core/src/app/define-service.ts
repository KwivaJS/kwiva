// defineService — business-logic unit (ADR-0008, 07-feature-catalog).
//
// `defineService(({ context }) => ({...}))`: const name IS the identity
// (must end with `Service`). The factory runs at boot with the app context;
// methods close over it, so `context.services.Other` resolves at call time.
//
// `loadService(Factory)` is the preferred call-site accessor: identity is the
// factory object itself, the return type is inferred from it, and the app
// context comes from the ambient scope (or an explicit second argument).

import type { AppContext, ServiceBag } from "../context/context";
import { currentContext } from "../context/context-als";
import { KwivaError } from "../errors/errors";

export interface ServiceFactory<T = Record<string, unknown>> {
  create(context: AppContext): T;
}

/** Infer a factory's public service API. */
export type ServiceApi<F> = F extends ServiceFactory<infer T> ? T : never;

/** Infer a named bag of service APIs from a bag of factories. */
export type ServicesOf<F extends Record<string, ServiceFactory>> = {
  [K in keyof F]: ServiceApi<F[K]>;
};

/** Where a service lookup gets its app context. */
export type ServiceContextSource = AppContext | { context: AppContext };

// Name identity mirrors `defineModel`'s WeakMap pattern: a factory cannot see
// its own const name, so discovery (or the explicit kernel registry) binds it.
const names = new WeakMap<ServiceFactory, string>();

/** Bind a factory to its const name. Called by discovery and `createKernel`. */
export function bindServiceName<F extends ServiceFactory>(
  factory: F,
  name: string
): F {
  names.set(factory, name);
  return factory;
}

/** The const name bound to a factory, if any. */
export function serviceNameOf(factory: ServiceFactory): string | undefined {
  return names.get(factory);
}

/** Define a service: business logic bound to app context, route-agnostic. */
export function defineService<T extends Record<string, unknown>>(
  factory: (ctx: { context: AppContext }) => T
): ServiceFactory<T> {
  return {
    create: (context: AppContext) => factory({ context }),
  };
}

/** True when a discovered unit is a `defineService` factory. */
function isServiceFactory(value: unknown): value is ServiceFactory {
  return (
    typeof value === "object" &&
    value !== null &&
    typeof (value as { create?: unknown }).create === "function"
  );
}

/**
 * Instantiate discovered service factories against the app kernel.
 * Discovery registers every object export in `src/app/services`, so helper
 * objects (mailables, scope helpers, barrels) are skipped like pages and
 * controllers are filtered by their owning packages.
 */
export function instantiateServices(
  factories: Record<string, ServiceFactory>,
  app: AppContext
): Record<string, unknown> {
  const services: Record<string, unknown> = {};
  for (const [name, factory] of Object.entries(factories)) {
    if (isServiceFactory(factory)) {
      services[name] = factory.create(app);
      bindServiceName(factory, name);
    }
  }
  return services;
}

function contextOf(source?: ServiceContextSource): AppContext | undefined {
  if (source === undefined) return currentContext();
  return "context" in source ? source.context : source;
}

function lookup<F extends ServiceFactory>(
  factory: F,
  source?: ServiceContextSource
): ServiceApi<F> | undefined {
  const context = contextOf(source);
  if (context === undefined) return undefined;
  const name = serviceNameOf(factory);
  if (name === undefined) return undefined;
  const service = (context.services as ServiceBag)[name];
  return service === undefined ? undefined : (service as ServiceApi<F>);
}

/**
 * Resolve a boot-instantiated service by factory identity. Throws when no
 * context is active or the factory is not registered in that context.
 */
export function loadService<F extends ServiceFactory>(
  factory: F,
  source?: ServiceContextSource
): ServiceApi<F> {
  const service = lookup(factory, source);
  if (service !== undefined) return service;
  if (contextOf(source) === undefined) {
    throw new KwivaError(
      "INTERNAL",
      "no context is active for loadService(); pass the app context explicitly as the second argument"
    );
  }
  const name = serviceNameOf(factory);
  throw new KwivaError(
    "INTERNAL",
    name === undefined
      ? "service factory is not bound to a const name; use a discovered service or register it with createKernel({ services })"
      : `service "${name}" is not registered in this app context`
  );
}

/** Non-throwing `loadService` — undefined when unavailable off-boot. */
export function maybeLoadService<F extends ServiceFactory>(
  factory: F,
  source?: ServiceContextSource
): ServiceApi<F> | undefined {
  return lookup(factory, source);
}
