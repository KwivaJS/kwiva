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

/** Instantiate discovered service factories against the app kernel. */
export function instantiateServices(
  factories: Record<string, ServiceFactory>,
  app: AppContext
): Record<string, unknown> {
  const services: Record<string, unknown> = {};
  for (const [name, factory] of Object.entries(factories)) {
    services[name] = factory.create(app);
  }
  return services;
}
