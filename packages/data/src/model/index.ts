// @kwiva/data — model domain: defineModel, field builder, registry, hooks.
export { defineModel, boundOf } from "./define-model";
export type {
  Model,
  ModelCore,
  BoundModel,
  InputOf,
  RowOf,
  RelationNames,
  SystemFields,
  ScopeFn,
  ModelOptionsInput,
} from "./define-model";
export type { InstanceRow } from "./define-model";
export {
  FieldBuilder,
  RelationBuilder,
  makeFieldsApi,
  isRelationBuilder,
} from "./fields";
export type {
  FieldsApi,
  FieldsRecord,
  FieldRuntime,
  RelationRuntime,
  AnyField,
  AnyRelation,
} from "./fields";
export {
  registerModel,
  resolveModel,
  registeredModels,
  resetRegistry,
} from "./register";
export { fireHooks, mergeHooks, hookNames } from "./hooks";
export type { HookHandler, HooksMap, HookContext } from "./hooks";
