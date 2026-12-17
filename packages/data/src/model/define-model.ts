// defineModel — the Eloquent-style model factory (10-database.md#models).
//
// `defineModel((f) => ({...}), options?)` compiles the field-builder DSL to
// core's frozen `ModelDefinition` and returns a `Model` class: query statics
// on the const, instances via `new`. The const name is the model identity —
// the table name derives from it at registration (`model/register.ts`).
//
// The heavy lifting lives in `compile-ir.ts`, `concerns/*`, and `types.ts`;
// this module wires them together and is the stable import path for the
// model type surface.

import type { IndexDefinition } from "@kwivajs/core";

import { makeFieldsApi } from "./fields";
import type {
  FieldBuilder,
  FieldsApi,
  FieldsRecord,
  RelationBuilder,
} from "./fields";
import { hookNames } from "./hooks";
import type { HooksMap } from "./hooks";
import { compileIR } from "./compile-ir";
import { createModelClass } from "./concerns/class";
import { buildIndexes } from "./concerns/indexes";
import { ensureImplicitPk, partitionFields } from "./concerns/partition";
import { attachStatics } from "./concerns/statics";
import { injectSystemFields } from "./concerns/system-fields";
import { bindModel } from "./register";
import type {
  BoundModel,
  Model,
  ModelOptionsInput,
  ScopeFn,
  ScopeMapOf,
  SystemFields,
} from "./types";
import type { RelationKind } from "@kwivajs/core";

export function defineModel<
  F extends FieldsRecord,
  const O extends ModelOptionsInput<F> = ModelOptionsInput<F>,
>(
  factory: (f: FieldsApi) => F,
  options?: O
): Model<SystemFields<F, O>, ScopeMapOf<F, O>> {
  const f = makeFieldsApi();
  const raw = factory(f) as Record<
    string,
    | FieldBuilder<unknown, boolean, boolean>
    | RelationBuilder<RelationKind, boolean>
  >;

  const { fields, relations } = partitionFields(raw);
  const opts = options ?? ({} as O);
  ensureImplicitPk(fields, opts.primaryKey);

  const timestamps = opts.timestamps ?? false;
  const softDelete = opts.softDelete ?? false;
  injectSystemFields(fields, {
    timestamps,
    softDelete,
    audit: opts.audit === true,
  });

  const hooks: HooksMap = { ...(opts.hooks ?? {}) };
  const scopes = { ...((opts.scopes ?? {}) as Record<string, ScopeFn<F>>) };
  const extraIndexes: IndexDefinition[] = buildIndexes(opts);

  const ir = compileIR(
    fields,
    relations,
    { timestamps, softDelete, routes: opts.routes ?? true, ...opts },
    extraIndexes,
    hookNames(hooks).map((name) => ({ name })),
    Object.keys(scopes).map((name) => ({ name }))
  );

  const bound: BoundModel = {
    name: undefined,
    table: undefined,
    ir,
    hooks,
    scopes: scopes as BoundModel["scopes"],
    computed: opts.computed ?? {},
    casts: opts.casts,
    accessors: opts.accessors,
    mutators: opts.mutators,
    globalScopes: (opts.globalScopes ?? []) as BoundModel["globalScopes"],
    fillable: opts.fillable,
    guarded: opts.guarded ?? [],
    tenantField: opts.tenantField,
    audited: opts.audited === true,
  };

  const ModelImpl = createModelClass(ir, bound);
  attachStatics(ModelImpl, bound, scopes);
  bindModel(ModelImpl, bound);
  if (opts.name !== undefined) {
    (ModelImpl as { bindName(name: string): void }).bindName(opts.name);
  }
  return ModelImpl as unknown as Model<SystemFields<F, O>, ScopeMapOf<F, O>>;
}

// ---------------------------------------------------------------------------
// Public type surface (stable import path for the model domain)
// ---------------------------------------------------------------------------

export type {
  Model,
  ModelCore,
  BoundModel,
  InputOf,
  RowOf,
  RelationNames,
  SystemFields,
  SystemKeys,
  ScopeFn,
  ScopeMapOf,
  ModelOptionsInput,
  ModelFields,
  ModelRow,
  ModelInput,
} from "./types";
export type { InstanceRow } from "./instance";
export type { FieldsApi, FieldsRecord } from "./fields";
export { fireHooks } from "./hooks";
export type { HookHandler, HooksMap } from "./hooks";
export { boundOf } from "./register";
