// Route mounting onto the Kwiva HTTP engine. Controller routes, auto-REST
// routes and WebSocket routes all travel the same compiled pipeline in
// `../engine/`; external handlers mount through `AppServer.mountFetch`.

import type { AppContext } from "@kwivajs/core";

import type { RouteDefinition } from "../controller/define-controller";
import { engineOf, type AppServer } from "./server";

/**
 * Mount compiled routes on the Kwiva engine. Kept as the public mounting seam;
 * the engine compiles each route once here (schemas split, chain frozen).
 */
export function mountRoutes(
  server: AppServer,
  routes: RouteDefinition[],
  appCtx: AppContext,
  resolvers?: Array<[string, unknown]>
): void {
  engineOf(server).addRoutes(routes, appCtx, resolvers);
}
