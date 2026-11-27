// @kwiva/core — app domain: defineApp, defineService, discovery, assembly.
export { defineApp } from "./define-app";
export type {
  AppDefinition,
  ModelUnit,
  ServiceDefinition,
  PolicyDefinition,
  ControllerDefinition,
  MiddlewareDefinition,
  JobDefinition,
  EventDefinition,
  TaskDefinition,
  CommandDefinition,
  PageDefinition,
  MacroDefinition,
  Resolver,
} from "./define-app";
export {
  DEFAULT_FOLDERS,
  derivePageRoute,
  discoverKind,
  discoverUnits,
} from "./discover";
export type { UnitKind, UnitRegistry, RegisteredUnit } from "./discover";
export { assembleApp } from "./assemble";
export { defineService, instantiateServices } from "./define-service";
export type { ServiceFactory } from "./define-service";
export { createKernel } from "./kernel";
export type { Kernel, KernelOptions } from "./kernel";
