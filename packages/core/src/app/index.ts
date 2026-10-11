// @kwiva/core — app domain: defineApp, defineService, discovery, assembly.
export {
  defineApp,
  assembleApp,
  discoverUnits,
  derivePageRoute,
  DEFAULT_FOLDERS,
} from "./define-app";
export type {
  AppDefinition,
  UnitKind,
  UnitRegistry,
  RegisteredUnit,
  ModelUnit,
  ServiceDefinition,
  PolicyDefinition,
  ControllerDefinition,
  MiddlewareDefinition,
  JobDefinition,
  EventDefinition,
  TaskDefinition,
  PageDefinition,
  MacroDefinition,
  Resolver,
} from "./define-app";
export { defineService, instantiateServices } from "./define-service";
export type { ServiceFactory } from "./define-service";
