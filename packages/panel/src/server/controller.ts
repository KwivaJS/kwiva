// Panel RPC controller. CRUD remains on the app's auto-REST surface. Routes
// come from PANEL_RPC_ROUTES so codegen and runtime share one table; handlers
// live in `rpc-handlers.ts`.

import {
  defineController,
  type Controller,
  type ControllerBuilder,
} from "@kwivajs/http";

import { PANEL_RPC_ROUTES } from "../core/rpc-routes";
import type { PanelContext } from "./context";
import { handlerFor } from "./rpc-handlers";

function registerRoutes(api: ControllerBuilder, context: PanelContext): void {
  const ability = context.config.auth.ability;
  for (const route of PANEL_RPC_ROUTES) {
    const options = {
      name: route.name,
      permission: `${ability}.${route.ability}`,
      handler: handlerFor(route.name, context),
    };
    if (route.method === "GET") api.get(route.path, options);
    else if (route.method === "POST") api.post(route.path, options);
    else api.put(route.path, options);
  }
}

/** Build the Panel controller for one booted context. */
export function createPanelController(context: PanelContext): Controller {
  const base = `${context.config.route.replace(/\/$/, "")}/_rpc`;
  return defineController({
    prefix: base,
    routes: (api) => registerRoutes(api, context),
  });
}
