// @kwiva/http — controller domain: defineController, guards, macros, route ids.
export {
  defineController,
  bindRouteIds,
  routeDetail,
} from "./define-controller";
export type {
  Controller,
  ControllerBuilder,
  ControllerOptions,
  GuardOptions,
  GuardScope,
  HttpMethod,
  RouteDefinition,
  RouteHandler,
  RouteOptions,
  StandardSchema,
  WsOptions,
} from "./define-controller";
export { defineRoute } from "./define-route";
export type { DefineRouteOptions } from "./define-route";
export { guard } from "./guard";
export { expandMacros } from "./macros";
export type { MacroDefinition, MacroExpansion, MacroHooks } from "./macros";
export { deriveRouteId } from "./route-ids";
