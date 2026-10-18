// Page-side service access.
//
// The import is TYPE-ONLY on purpose: pages are part of the browser bundle,
// so a runtime import of a service (which imports `@kwiva/data` → `bun:sql`,
// PGLite) would drag the data engine into the browser build. `load` runs on
// the server, where boot has already instantiated services into the app
// context — the page looks one up by name and casts it to its API type.

import type { HttpContext } from "@kwiva/http";

/** Look up a boot-instantiated service by const name (undefined off-boot). */
export function serviceOf<T>(ctx: HttpContext, name: string): T | undefined {
  const services = ctx.context.services;
  return services[name] as T | undefined;
}
