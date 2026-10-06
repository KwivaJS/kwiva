// defineModel — the Eloquent-style model factory (10-database.md#models).
//
// `defineModel((f) => ({...}), options?)` compiles the field-builder DSL to
// core's frozen `ModelDefinition` and returns a `Model` class: query statics
// on the const, instances via `new`. The const name is the model identity —
// the table name derives from it at registration (`model/register.ts`).

import {
  toSnakeCase,
  type FieldDefinition,
  type HookDefinition,
  type IndexDefinition,
  type ModelDefinition,
  type ModelHook,
  type ModelOptions,
  type RelationDefinition,
  type ScopeDefinition,
} from "@kwiva/core";

import pluralize from "pluralize";

import { QueryBuilder } from "../query/builder";
import type { FieldRefArg, ScopedBuilder } from "../query/builder";
import type { InstanceRow } from "../query/instance";
import { createInstance } from "../query/instance";
import {
  fireHooks,
  mergeHooks,
  hookNames,
  type HookHandler,
  type HooksMap,
} from "./hooks";
import { isRelationBuilder, makeFieldsApi } from "./fields";
import type {
  FieldBuilder,
  FieldsApi,
  FieldsRecord,
  RelationBuilder,
} from "./fields";
import type { RelationKind } from "@kwiva/core";

// ---------------------------------------------------------------------------
// Row / input / relation-name inference
// ---------------------------------------------------------------------------

type ScalarKeys<F extends FieldsRecord> = {
  [K in keyof F]: F[K] extends { __brand: { relation: true } } ? never : K;
}[keyof F];

type InputIsOptional<F extends FieldsRecord, K extends keyof F> =
  F[K] extends FieldBuilder<unknown, infer O, infer D>
    ? O extends true
      ? true
      : D extends true
        ? true
        : false
    : false;

/** Hydrated row: scalar fields + belongsTo FK columns (`author` → `authorId`). */
export type RowOf<F extends FieldsRecord> = {
  [K in ScalarKeys<F>]: F[K] extends FieldBuilder<infer T, infer O, boolean>
    ? O extends true
      ? T | undefined
      : T
    : never;
} & {
  [
    K in keyof F as F[K] extends RelationBuilder<"belongsTo", boolean>
      ? `${K & string}Id`
      : never
  ]: F[K] extends RelationBuilder<"belongsTo", infer O>
    ? O extends true
      ? string | undefined
      : string
    : never;
};

/** Create/update input: optional/defaulted fields (and PK) are optional. */
export type InputOf<F extends FieldsRecord> = {
  [
    K in ScalarKeys<F> as InputIsOptional<F, K> extends true ? K : never
  ]?: F[K] extends FieldBuilder<infer T, boolean, boolean> ? T : never;
} & {
  [
    K in ScalarKeys<F> as InputIsOptional<F, K> extends true ? never : K
  ]: F[K] extends FieldBuilder<infer T, boolean, boolean> ? T : never;
} & {
  [
    K in keyof F as F[K] extends RelationBuilder<"belongsTo", boolean>
      ? `${K & string}Id`
      : never
  ]?: string;
};

/** Relation names declared in the factory (for typed `.with()`). */
export type RelationNames<F extends FieldsRecord> = {
  [K in keyof F as F[K] extends { __brand: { relation: true } } ? K : never]: K;
};

/** System field keys injected by options (timestamps / softDelete / audit). */
export type SystemKeys<O> =
  | (O extends { timestamps: true } ? "createdAt" | "updatedAt" : never)
  | (O extends { softDelete: true } ? "deletedAt" : never)
  | (O extends { audit: true } ? "createdBy" | "updatedBy" : never);

/** System field definitions (user-declared fields of the same name win). */
export type SystemField<K> = K extends "createdAt" | "updatedAt"
  ? FieldBuilder<Date, false, true>
  : K extends "deletedAt"
    ? FieldBuilder<Date, true, true>
    : K extends "createdBy" | "updatedBy"
      ? FieldBuilder<string, false, true>
      : never;

/**
 * Fields + injected system columns as ONE mapped type (never an
 * intersection — intersections with `Record<string, never>` poison indexed
 * access and erase every key from `RowOf`).
 */
export type SystemFields<F extends FieldsRecord, O> = {
  [K in keyof F | SystemKeys<O>]: K extends keyof F
    ? F[K]
    : K extends SystemKeys<O>
      ? SystemField<K>
      : never;
};

export type ScopeFn<F extends FieldsRecord> = (
  query: QueryBuilder<F, RowOf<F>>,
  ...args: any[]
) => unknown;

/** Extract the scope map from options (scope names become typed statics). */
export type ScopeMapOf<F extends FieldsRecord, O> = O extends {
  scopes: infer S;
}
  ? S extends Record<string, ScopeFn<F>>
    ? S
    : Record<string, never>
  : Record<string, never>;

// ---------------------------------------------------------------------------
// Options
// ---------------------------------------------------------------------------

export interface ModelOptionsInput<F extends FieldsRecord = FieldsRecord> {
  timestamps?: boolean;
  softDelete?: boolean;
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
  routes?: boolean;
  primaryKey?: string;
  scopes?: Record<string, ScopeFn<F>>;
  hooks?: HooksMap;
  indexes?: Array<{ columns: string[]; unique?: boolean; name?: string }>;
}

// ---------------------------------------------------------------------------
// Bound model (runtime state shared with query/, relations/, rest/)
// ---------------------------------------------------------------------------

export interface BoundModel {
  /** Registered const name (undefined until `registerModel`). */
  name: string | undefined;
  /** Derived table name (undefined until registration). */
  table: string | undefined;
  ir: ModelDefinition;
  hooks: HooksMap;
  // Loose holder: scope fns are typed at the `defineModel` boundary
  // (`ScopeFn<F>`); internally they are called with a rooted builder.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  scopes: Record<string, (query: any, ...args: any[]) => unknown>;
  computed: Record<string, (row: Record<string, unknown>) => unknown>;
  fillable: string[] | undefined;
  guarded: string[];
  tenantField: string | undefined;
}

// ---------------------------------------------------------------------------
// Model type (statics + constructor + scopes)
// ---------------------------------------------------------------------------

export type Model<
  F extends FieldsRecord = FieldsRecord,
  S extends Record<string, unknown> = Record<string, unknown>,
> = ModelCore<F> & {
  /** Phantom: precise create-input shape (see `ModelInput`). Never read at runtime. */
  readonly __modelInput: InputOf<F>;
  /** Chainable DDL additions (append to the IR, return this model). */
  index(columns: string[], name?: string): Model<F, S>;
  unique(columns: string[], name?: string): Model<F, S>;
  hook(name: ModelHook, handler: HookHandler): Model<F, S>;
} & {
  [K in keyof S]: (...args: any[]) => ScopedBuilder<F, S>;
} & {
  new (data?: Partial<InputOf<F>>): InstanceRow<F>;
  /** Internal: stamp the registered name + table (called by `registerModel`). */
  bindName(name: string): void;
};

/** Extract the fields record (incl. injected system fields) from a Model. */
export type ModelFields<M> =
  M extends Model<infer F, Record<string, unknown>> ? F : never;

/** Extract the hydrated row type from a Model (via its own methods — robust). */
export type ModelRow<M> = M extends { firstOrFail(): Promise<infer I> }
  ? I
  : never;

/** Extract the create-input type from a Model (phantom, requiredness kept). */
export type ModelInput<M> = M extends { __modelInput: infer I } ? I : never;

export interface ModelCore<F extends FieldsRecord> {
  readonly ir: ModelDefinition;
  // -- query entry points (root builder) --
  where: QueryBuilder<F, RowOf<F>>["where"];
  orWhere: QueryBuilder<F, RowOf<F>>["orWhere"];
  whereIn: QueryBuilder<F, RowOf<F>>["whereIn"];
  whereNotIn: QueryBuilder<F, RowOf<F>>["whereNotIn"];
  whereNull: QueryBuilder<F, RowOf<F>>["whereNull"];
  whereNotNull: QueryBuilder<F, RowOf<F>>["whereNotNull"];
  whereBetween: QueryBuilder<F, RowOf<F>>["whereBetween"];
  whereLike: QueryBuilder<F, RowOf<F>>["whereLike"];
  orderBy: QueryBuilder<F, RowOf<F>>["orderBy"];
  limit: QueryBuilder<F, RowOf<F>>["limit"];
  offset: QueryBuilder<F, RowOf<F>>["offset"];
  select: QueryBuilder<F, RowOf<F>>["select"];
  distinct: QueryBuilder<F, RowOf<F>>["distinct"];
  with: QueryBuilder<F, RowOf<F>>["with"];
  withTrashed: QueryBuilder<F, RowOf<F>>["withTrashed"];
  onlyTrashed: QueryBuilder<F, RowOf<F>>["onlyTrashed"];
  tenant(id: string): QueryBuilder<F, RowOf<F>>;
  scope(name: string, ...args: any[]): QueryBuilder<F, RowOf<F>>;
  whereRecord(record: Record<string, unknown>): QueryBuilder<F, RowOf<F>>;
  all(): Promise<Array<InstanceRow<F>>>;
  get(): Promise<Array<InstanceRow<F>>>;
  first(): Promise<InstanceRow<F> | null>;
  firstOrFail(): Promise<InstanceRow<F>>;
  find(id: string): Promise<InstanceRow<F> | null>;
  findOrFail(id: string): Promise<InstanceRow<F>>;
  findMany(ids: string[]): Promise<Array<InstanceRow<F>>>;
  firstOrCreate(
    match: Partial<InputOf<F>>,
    extra?: Partial<InputOf<F>>
  ): Promise<InstanceRow<F>>;
  updateOrCreate(
    match: Partial<InputOf<F>>,
    values: Partial<InputOf<F>>
  ): Promise<InstanceRow<F>>;
  create(input: Partial<InputOf<F>>): Promise<InstanceRow<F>>;
  insert(rows: Array<Partial<InputOf<F>>>): Promise<void>;
  destroy(id: string): Promise<boolean>;
  count(): Promise<number>;
  exists(): Promise<boolean>;
  value<K extends keyof RowOf<F>>(
    field: FieldRefArg<F, K>
  ): Promise<RowOf<F>[K] | null>;
  chunk(
    size: number,
    fn: (rows: Array<InstanceRow<F>>) => void | Promise<void>
  ): Promise<void>;
  lazy(size?: number): AsyncGenerator<InstanceRow<F>>;
  cursor(): AsyncGenerator<InstanceRow<F>>;
  max(field: FieldRefArg<F>): Promise<number | null>;
  sum(field: FieldRefArg<F>): Promise<number | null>;
  avg(field: FieldRefArg<F>): Promise<number | null>;
  pluck<K extends keyof RowOf<F>>(
    field: FieldRefArg<F, K>
  ): Promise<Array<RowOf<F>[K]>>;
}

/** Hydrated instance: row fields + persistence API. */
export type { InstanceRow } from "../query/instance";
export type { FieldsApi, FieldsRecord } from "./fields";

// ---------------------------------------------------------------------------
// IR compilation
// ---------------------------------------------------------------------------

const SYSTEM_COLUMNS: Record<string, { kind: "dateTime"; nullable: boolean }> =
  {
    createdAt: { kind: "dateTime", nullable: false },
    updatedAt: { kind: "dateTime", nullable: false },
    deletedAt: { kind: "dateTime", nullable: true },
  };

function compileIR(
  fields: Record<string, FieldBuilder<unknown, boolean, boolean>>,
  relations: Record<string, RelationBuilder<RelationKind, boolean>>,
  options: {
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
  },
  extraIndexes: IndexDefinition[],
  hookList: HookDefinition[],
  scopeList: ScopeDefinition[]
): ModelDefinition {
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
      ...(d.description !== undefined ? { description: d.description } : {}),
    };
  }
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
    };
  }
  return {
    irVersion: 1,
    fields: irFields,
    relations: irRelations,
    indexes: extraIndexes,
    options: {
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
    },
    hooks: hookList,
    scopes: scopeList,
  };
}

// ---------------------------------------------------------------------------
// defineModel
// ---------------------------------------------------------------------------

/** Methods forwarded from the Model const to a root query builder. */
const ENTRYPOINTS = [
  "where",
  "orWhere",
  "whereIn",
  "whereNotIn",
  "whereNull",
  "whereNotNull",
  "whereBetween",
  "whereLike",
  "orderBy",
  "limit",
  "offset",
  "select",
  "distinct",
  "with",
  "withTrashed",
  "onlyTrashed",
  "tenant",
  "scope",
  "whereRecord",
] as const;

export function defineModel<
  F extends FieldsRecord,
  const O extends ModelOptionsInput<F> = ModelOptionsInput<F>,
>(
  factory: (f: FieldsApi) => F,
  options?: O
): Model<SystemFields<F, O>, ScopeMapOf<F, O>> {
  type FF = SystemFields<F, O>;
  const f = makeFieldsApi();
  const raw = factory(f) as Record<
    string,
    | FieldBuilder<unknown, boolean, boolean>
    | RelationBuilder<RelationKind, boolean>
  >;

  const fields: Record<string, FieldBuilder<unknown, boolean, boolean>> = {};
  const relations: Record<string, RelationBuilder<RelationKind, boolean>> = {};
  for (const [key, value] of Object.entries(raw)) {
    if (isRelationBuilder(value)) relations[key] = value;
    else fields[key] = value;
  }

  // Implicit uuid PK when the model declares none.
  if (!Object.values(fields).some((b) => b.desc.primaryKey)) {
    fields["id"] = makeFieldsApi().id() as FieldBuilder<
      unknown,
      boolean,
      boolean
    >;
  }

  const opts = options ?? ({} as O);
  const timestamps = opts.timestamps ?? false;
  const softDelete = opts.softDelete ?? false;

  // Inject system columns (created_at/updated_at/deleted_at/createdBy/updatedBy).
  const api = makeFieldsApi();
  if (timestamps) {
    if (fields["createdAt"] === undefined)
      fields["createdAt"] = api.dateTime() as FieldBuilder<
        unknown,
        boolean,
        boolean
      >;
    if (fields["updatedAt"] === undefined)
      fields["updatedAt"] = api.dateTime() as FieldBuilder<
        unknown,
        boolean,
        boolean
      >;
  }
  if (softDelete && fields["deletedAt"] === undefined) {
    fields["deletedAt"] = api.dateTime().optional() as FieldBuilder<
      unknown,
      boolean,
      boolean
    >;
  }
  if (opts.audit === true) {
    if (fields["createdBy"] === undefined)
      fields["createdBy"] = api.uuid() as FieldBuilder<
        unknown,
        boolean,
        boolean
      >;
    if (fields["updatedBy"] === undefined)
      fields["updatedBy"] = api.uuid() as FieldBuilder<
        unknown,
        boolean,
        boolean
      >;
  }

  const hooks: HooksMap = { ...(opts.hooks ?? {}) };
  const scopes = { ...((opts.scopes ?? {}) as Record<string, ScopeFn<F>>) };
  const extraIndexes: IndexDefinition[] = [
    ...(opts.indexes ?? []).map((i) => ({
      columns: i.columns,
      unique: i.unique ?? false,
      ...(i.name !== undefined ? { name: i.name } : {}),
    })),
    ...(opts.uniques ?? []).map((columns) => ({ columns, unique: true })),
  ];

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
    fillable: opts.fillable,
    guarded: opts.guarded ?? [],
    tenantField: opts.tenantField,
  };

  // The Model class: instances via `new`, query statics on the const.
  class ModelImpl {
    static readonly ir: ModelDefinition = ir;

    static bindName(name: string): void {
      bound.name = name;
      bound.table = tableFor(name);
    }

    static index(columns: string[], name?: string): unknown {
      ir.indexes.push({
        columns,
        unique: false,
        ...(name !== undefined ? { name } : {}),
      });
      return ModelImpl;
    }

    static unique(columns: string[], name?: string): unknown {
      ir.indexes.push({
        columns,
        unique: true,
        ...(name !== undefined ? { name } : {}),
      });
      return ModelImpl;
    }

    static hook(hook: ModelHook, handler: HookHandler): unknown {
      bound.hooks = mergeHooks(bound.hooks, hook, handler);
      if (!ir.hooks.some((h) => h.name === hook)) ir.hooks.push({ name: hook });
      return ModelImpl;
    }

    constructor(data: Partial<InputOf<FF>> = {}) {
      return createInstance(bound, data, false);
    }
  }

  // Root-builder entry points.
  for (const method of ENTRYPOINTS) {
    (ModelImpl as unknown as Record<string, (...args: unknown[]) => unknown>)[
      method
    ] = (...args: unknown[]) => {
      const qb = new QueryBuilder<FF, RowOf<FF>>(bound as BoundModel);
      return (
        (qb as unknown as Record<string, (...a: unknown[]) => unknown>)[
          method
        ] as (...a: unknown[]) => unknown
      )(...args);
    };
  }

  // Terminals + mutations + aggregates as statics.
  const terminal =
    (method: string) =>
    (...args: unknown[]) => {
      const qb = new QueryBuilder<FF, RowOf<FF>>(bound as BoundModel);
      return (
        (qb as unknown as Record<string, (...a: unknown[]) => unknown>)[
          method
        ] as (...a: unknown[]) => unknown
      )(...args);
    };
  for (const method of [
    "all",
    "get",
    "first",
    "firstOrFail",
    "find",
    "findOrFail",
    "findMany",
    "firstOrCreate",
    "updateOrCreate",
    "create",
    "insert",
    "destroy",
    "count",
    "exists",
    "chunk",
    "lazy",
    "cursor",
    "max",
    "sum",
    "avg",
    "pluck",
    "value",
  ]) {
    (ModelImpl as unknown as Record<string, (...args: unknown[]) => unknown>)[
      method
    ] = terminal(method);
  }

  // Scope statics: `Post.active()` → rooted builder with the scope applied
  // and sibling scopes attached (scope-first chaining to any depth).
  for (const [name, fn] of Object.entries(scopes)) {
    (ModelImpl as unknown as Record<string, (...args: unknown[]) => unknown>)[
      name
    ] = (...args: unknown[]) => {
      const qb = new QueryBuilder<FF, RowOf<FF>>(
        bound as BoundModel
      ).withScopes(scopes as Record<string, (...args: any[]) => unknown>);
      const out = (fn as (...a: unknown[]) => unknown)(qb, ...args);
      return (out ?? qb) as QueryBuilder<FF, RowOf<FF>>;
    };
  }

  bindings.set(ModelImpl, bound as BoundModel);
  return ModelImpl as unknown as Model<SystemFields<F, O>, ScopeMapOf<F, O>>;
}

const bindings = new WeakMap<object, BoundModel>();

/** The bound runtime state for a defined model (used by relations/rest). */
export function boundOf(model: object): BoundModel | undefined {
  return bindings.get(model);
}

function tableFor(name: string): string {
  return toSnakeCase(pluralize(name));
}

export { fireHooks };
export type { HookHandler, HooksMap };
