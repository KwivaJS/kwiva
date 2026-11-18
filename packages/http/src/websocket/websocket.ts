// WebSocket routes — `api.ws()` compiled to Elysia `.ws()` (ADR-0011).
//
// Install: register the Elysia websocket plugin once per app, then for every
// WS route mount one `.ws()` with the upgrade pipeline (`beforeHandle`) and
// the connection handlers (`open`/`message`/`close`) from `./connection`.
//
// - Route methods use private state: invoke `.ws()` via `.call(app, …)`.

import { Elysia } from "elysia";
import { websocket as wsPlugin } from "elysia/websocket";

import type { AppContext } from "@kwiva/core";

import type { RouteDefinition } from "../controller/define-controller";
import { handleWsClose, handleWsMessage, openConnection } from "./connection";
import { compileWsBeforeHandle } from "./upgrade";

export type { WsContext } from "./connection";

const wsReady = new WeakSet<object>();

/** Mount `api.ws()` routes: upgrade pipeline + generator bridge. */
export function mountWsRoutes(
  app: Elysia,
  routes: RouteDefinition[],
  appCtx: AppContext,
  resolvers?: Array<[string, unknown]>
): void {
  if (!wsReady.has(app)) {
    app.use(wsPlugin());
    wsReady.add(app);
  }
  const wsMethod = (
    app as unknown as { ws: (path: string, hook: unknown) => void }
  ).ws;
  for (const route of routes) {
    if (route.method !== "WS" || route.ws === undefined) continue;
    const beforeHandle = compileWsBeforeHandle(route, appCtx, resolvers);
    wsMethod.call(app, route.fullPath, {
      // Hidden from the OpenAPI plugin (WS has no HTTP operation).
      detail: { hide: true },
      beforeHandle,
      open: (ws: object) => openConnection(ws, appCtx, route),
      message: (ws: object, body: unknown) => handleWsMessage(ws, body),
      close: (ws: object) => handleWsClose(ws),
    });
  }
}
