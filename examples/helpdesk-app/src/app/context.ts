// App-context bridge for work units that run outside a request.
//
// Commands, jobs and tasks do not receive an `AppContext`, but the
// composition root knows it at boot. Work units resolve services by factory
// identity with `loadService(Foo, requireAppContext())`; no service-bag names
// (which are module-scoped) and no `any` bag are used.

import { KwivaError, type AppContext } from "@kwivajs/core";

let bound: AppContext | undefined;

/** Bind the booted app context so work units can resolve app services. */
export function bindAppContext(context: AppContext): void {
  bound = context;
}

/** Detach a previously bound context (tests / hot reload). */
export function unbindAppContext(): void {
  bound = undefined;
}

/** The bound app context, or `undefined` when no context was installed. */
export function appContext(): AppContext | undefined {
  return bound;
}

/** The bound app context, failing loudly when a work unit runs off-boot. */
export function requireAppContext(): AppContext {
  if (bound === undefined) {
    throw new KwivaError(
      "INTERNAL",
      "no app context is bound; boot the app before running this work unit"
    );
  }
  return bound;
}
