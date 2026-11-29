// Optional app-context bridge for work units that run outside a request.
//
// `defineListener`, `defineJob`, `defineTask` and `defineMcpTool` do not hand an
// `AppContext` to their handlers, and core has no ambient app ALS. Work units
// therefore call `ticketServices()` here: the composition root may bind the
// real app context once at boot, and every unit falls back to process-wide
// framework helpers (mail, cache, storage, storage, logger) when it is absent.
// Binding is additive — nothing in the app breaks if boot never calls it.

import type { AppContext } from "@kwiva/core";

import type { HelpdeskServices } from "../contracts";

let bound: AppContext | undefined;

/** Bind the booted app context so work units can resolve app services. */
export function bindTicketAppContext(context: AppContext): void {
  bound = context;
}

/** Detach a previously bound context (tests / hot reload). */
export function unbindTicketAppContext(): void {
  bound = undefined;
}

/** The bound service bag, or `undefined` when no context was installed. */
export function ticketServices(): HelpdeskServices | undefined {
  const services = bound?.services;
  return services === undefined
    ? undefined
    : (services as unknown as HelpdeskServices);
}
