// @kwivajs/core — modules domain: defineModule, scopes, mirror folders.

export { defineModule, isModuleDefinition } from "./define-module";
export {
  MODULE_ROOT,
  moduleFolder,
  moduleFolderFor,
  moduleKindFolder,
  moduleRelativeFolder,
} from "./folders";
export { scopedName, unitKey, unitSource } from "./identity";
export { discoverModules } from "./discover-modules";
export { discoverAppKind, discoverModuleUnits } from "./discover-module-units";
export type {
  ModuleAssembly,
  ModuleDefinition,
  ModuleOptions,
  ModuleRegistry,
  ModuleScope,
  ModuleUnitRegistry,
  ScopedRegisteredUnit,
} from "./types";
