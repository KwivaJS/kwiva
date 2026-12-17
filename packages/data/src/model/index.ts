// @kwivajs/data — model domain: defineModel, field builder, registry, hooks.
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
export { resolveModel, registeredModels, resetRegistry } from "./register";
export type {
  ModelRegistry,
  ModelTarget,
  RegisteredModelName,
} from "./registry";
export {
  clearModelEventHandlers,
  fireHooks,
  hookNames,
  mergeHooks,
  onModelEvent,
} from "./hooks";
export type {
  HookContext,
  HookHandler,
  HooksMap,
  ModelEvent,
  ModelEventMeta,
  ModelEventHandler,
} from "./hooks";
