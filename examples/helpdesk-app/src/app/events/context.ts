// Optional app-context bridge for work units that run outside a request.
//
// `defineListener`, `defineJob`, `defineTask` and `defineMcpTool` do not hand an
// `AppContext` to their handlers. Work units resolve app services from the
// bound app context with `loadService(Foo, appContext()!)` /
// `maybeLoadService(Foo, appContext())`. When no context is bound, callers
// fall back to process-wide framework helpers (mail, cache, storage, logger).
// No `HelpdeskServices`.

import type { AppContext, ServiceBag } from "@kwiva/core";

/** Service bag with typed access preserved for work-unit callers. */
export type BoundServices = ServiceBag & { readonly [key: string]: any };

let bound: AppContext | undefined;

/** Bind the booted app context so work units can resolve app services. */
export function bindTicketAppContext(context: AppContext): void {
  bound = context;
}

/** Detach a previously bound context (tests / hot reload). */
export function unbindTicketAppContext(): void {
  bound = undefined;
}

/** The bound app context, or `undefined` when no context was installed. */
export function appContext(): AppContext | undefined {
  return bound;
}

/** The bound service bag, or `undefined` when no context was installed. */
export function ticketServices(): BoundServices | undefined {
  return bound?.services;
}
