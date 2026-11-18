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
  MiddlewareGroupOptions,
  ModelFinder,
  RouteDefinition,
  RouteHandler,
  RouteOptions,
  StandardSchema,
  WsOptions,
} from "./define-controller";
export { defineRoute } from "./define-route";
export type { DefineRouteOptions } from "./define-route";
export { defineContract } from "./define-contract";
export type {
  Contract,
  ContractAuthorize,
  ContractContext,
  ContractInputOf,
  ContractOutputOf,
  ContractPrepare,
  ContractRawInput,
  ContractRequestOptions,
  ContractResponseOptions,
  ContractRouteOptions,
  ContractTransform,
  DefineContractOptions,
  DefineContractRouteOptions,
  InferSection,
  MergedParams,
  PathParams,
  SectionedInputSchema,
} from "./define-contract";
export { guard } from "./guard";
export { expandMacros } from "./macros";
export type { MacroDefinition, MacroExpansion, MacroHooks } from "./macros";
export { deriveRouteId } from "./route-ids";
