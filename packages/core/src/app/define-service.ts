// defineService — business-logic unit (ADR-0008, 07-feature-catalog).
//
// `defineService(({ context }) => ({...}))`: const name IS the identity
// (must end with `Service`). The factory runs at boot with the app context;
// methods close over it, so `context.services.Other` resolves at call time.

import type { AppContext } from "../context/context";

export interface ServiceFactory<
  T extends Record<string, unknown> = Record<string, unknown>,
> {
  create(context: AppContext): T;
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
    if (isServiceFactory(factory)) services[name] = factory.create(app);
  }
  return services;
}
