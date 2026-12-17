// @kwivajs/core — model domain: frozen additive-only model IR.
export { MODEL_IR_VERSION } from "./definition";
export type { ModelDefinition } from "./definition";
export type {
  FieldDefinition,
  FieldKind,
  IndexDefinition,
  OnDeleteAction,
  RelationDefinition,
  RelationKind,
} from "./fields";
export type { HookDefinition, ModelHook, ScopeDefinition } from "./hooks";
export { SEARCH_LANGUAGE_PATTERN } from "./options";
export type {
  ModelOptions,
  ModelSearchField,
  ModelSearchOptions,
  SearchWeight,
} from "./options";
export { toSnakeCase } from "./naming";
