// Page-side service access (type-only).
//
// Pages are part of the browser bundle, so a runtime import of a service
// (which imports `@kwivajs/data` -> `bun:sql`, PGLite) would drag the data
// engine into the browser build. `load` runs on the server, where boot has
// already instantiated services into the app context. We read the bag by key
// and type it from the factory (`ServiceApi<typeof Factory>`); only the
// factory is a type-only import. The single cast lives here.

import type { ServiceApi, ServiceFactory } from "@kwivajs/core";
import type { HttpContext } from "@kwivajs/http";

/** Look up a boot-instantiated service by const name (undefined off-boot). */
export function pageService<F extends ServiceFactory>(
  ctx: HttpContext,
  name: string
): ServiceApi<F> | undefined {
  const bag = ctx.context.services as Record<string, unknown>;
  return bag[name] as ServiceApi<F> | undefined;
}

import type { TodoStatsService } from "../../app/services/todo-stats";

/** TodoStatsService shorthand (type-only factory import keeps data out of the browser). */
export function statsService(
  ctx: HttpContext
): ServiceApi<typeof TodoStatsService> | undefined {
  return pageService<typeof TodoStatsService>(ctx, "TodoStatsService");
}
