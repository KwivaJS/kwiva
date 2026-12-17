// @kwivajs/core — app domain: defineApp, defineService, discovery, assembly.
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
  ListenerDefinition,
  WorkflowDefinition,
  TaskDefinition,
  CommandDefinition,
  PageDefinition,
  MacroDefinition,
  Resolver,
  ModuleUnit,
  PanelUnit,
  DatabaseAppOptions,
  AuthAppOptions,
  JobsAppOptions,
  JobsDatabaseHandle,
  JobsQueueInstaller,
  JobsRuntimeLike,
  McpAppOptions,
  EventsAppOptions,
} from "./define-app";
export {
  DEFAULT_FOLDERS,
  derivePageRoute,
  discoverKind,
  discoverPaths,
  discoverUnits,
} from "./discover";
export type {
  UnitKind,
  UnitRegistry,
  RegisteredUnit,
  DiscoverOptions,
} from "./discover";
export { assembleApp, assembleModules } from "./assemble";
export { joinRoutePath } from "./route-path";
export { loadAppDefinition } from "./load-app-definition";
export {
  defineModule,
  isModuleDefinition,
  MODULE_ROOT,
  moduleFolder,
  moduleFolderFor,
  moduleKindFolder,
  moduleRelativeFolder,
  discoverModules,
  discoverModuleUnits,
  discoverAppKind,
  scopedName,
  unitKey,
  unitSource,
} from "./modules";
export type {
  ModuleAssembly,
  ModuleDefinition,
  ModuleOptions,
  ModuleRegistry,
  ModuleScope,
  ModuleUnitRegistry,
  ScopedRegisteredUnit,
} from "./modules";
export {
  bindServiceName,
  defineService,
  instantiateServices,
  loadService,
  maybeLoadService,
  serviceNameOf,
} from "./define-service";
export type {
  ServiceApi,
  ServiceContextSource,
  ServiceFactory,
  ServicesOf,
} from "./define-service";
export { createKernel } from "./kernel";
export type { Kernel, KernelOptions } from "./kernel";
