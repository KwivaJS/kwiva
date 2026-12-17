// Field-builder DSL → frozen core `ModelDefinition` (the model IR).

import {
  toSnakeCase,
  type FieldDefinition,
  type HookDefinition,
  type IndexDefinition,
  type ModelDefinition,
  type ModelOptions,
  type ModelSearchOptions,
  type RelationDefinition,
  type ScopeDefinition,
} from "@kwivajs/core";

import type { FieldBuilder, RelationBuilder } from "./fields";
import type { RelationKind } from "@kwivajs/core";

interface CompileOptions {
  timestamps: boolean;
  softDelete: boolean;
  audit?: boolean;
  tenantField?: string;
  permission?: string;
  fillable?: string[];
  guarded?: string[];
  hidden?: string[];
  visible?: string[];
  appends?: string[];
  computed?: Record<string, (row: Record<string, unknown>) => unknown>;
  uniques?: string[][];
  routes: boolean;
  primaryKey?: string;
  optimisticLock?: string;
  search?: ModelSearchOptions;
  rest?: ModelOptions["rest"];
}

export function compileIR(
  fields: Record<string, FieldBuilder<unknown, boolean, boolean>>,
  relations: Record<string, RelationBuilder<RelationKind, boolean>>,
  options: CompileOptions,
  extraIndexes: IndexDefinition[],
  hookList: HookDefinition[],
  scopeList: ScopeDefinition[]
): ModelDefinition {
  return {
    irVersion: 1,
    fields: compileFields(fields),
    relations: compileRelations(relations),
    indexes: extraIndexes,
    options: compileOptions(options),
    hooks: hookList,
    scopes: scopeList,
  };
}

function compileFields(
  fields: Record<string, FieldBuilder<unknown, boolean, boolean>>
): Record<string, FieldDefinition> {
  const irFields: Record<string, FieldDefinition> = {};
  for (const [name, builder] of Object.entries(fields)) {
    const d = builder.desc;
    irFields[name] = {
      name,
      column: toSnakeCase(name),
      kind: d.kind,
      nullable: d.optional,
      hasDefault: d.hasDefault,
      unique: d.unique,
      indexed: d.indexed,
      primaryKey: d.primaryKey,
      ...(d.hasDefault ? { default: d.defaultValue } : {}),
      ...(d.enumValues !== undefined ? { enumValues: d.enumValues } : {}),
      ...(d.dimensions !== undefined ? { dimensions: d.dimensions } : {}),
      ...(d.description !== undefined ? { description: d.description } : {}),
    };
  }
  return irFields;
}

function compileRelations(
  relations: Record<string, RelationBuilder<RelationKind, boolean>>
): Record<string, RelationDefinition> {
  const irRelations: Record<string, RelationDefinition> = {};
  for (const [name, builder] of Object.entries(relations)) {
    const d = builder.desc;
    // `through` stays unset: the conventional pivot resolves once the model
    // name is known (registration), in the loader and migrateGenerate.
    irRelations[name] = {
      name,
      type: d.kind,
      target: d.target,
      nullable: d.optional,
      ...(d.throughModel !== undefined ? { throughModel: d.throughModel } : {}),
      ...(d.morphName !== undefined ? { morphName: d.morphName } : {}),
    };
  }
  return irRelations;
}

function compileOptions(options: CompileOptions): ModelDefinition["options"] {
  return {
    timestamps: options.timestamps,
    softDelete: options.softDelete,
    audit: options.audit ?? false,
    ...(options.tenantField !== undefined
      ? { tenantField: options.tenantField }
      : {}),
    ...(options.permission !== undefined
      ? { permission: options.permission }
      : {}),
    ...(options.fillable !== undefined ? { fillable: options.fillable } : {}),
    ...(options.guarded !== undefined ? { guarded: options.guarded } : {}),
    ...(options.hidden !== undefined ? { hidden: options.hidden } : {}),
    ...(options.visible !== undefined ? { visible: options.visible } : {}),
    ...(options.appends !== undefined ? { appends: options.appends } : {}),
    ...(options.computed !== undefined
      ? { computed: Object.keys(options.computed) }
      : {}),
    ...(options.uniques !== undefined ? { uniques: options.uniques } : {}),
    routes: options.routes,
    ...(options.primaryKey !== undefined
      ? { primaryKey: options.primaryKey }
      : {}),
    ...(options.optimisticLock !== undefined
      ? { optimisticLock: options.optimisticLock }
      : {}),
    ...(options.search !== undefined ? { search: options.search } : {}),
    ...(options.rest !== undefined ? { rest: options.rest } : {}),
  };
}
