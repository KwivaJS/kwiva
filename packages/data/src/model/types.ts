// Model type surface — row/input/relation inference, options, and the bound
// runtime state shared with query/, relations/, rest/.

import type {
  ModelDefinition,
  ModelHook,
  ModelOptions,
  ModelSearchOptions,
} from "@kwivajs/core";

import type {
  QueryBuilder,
  FieldRefArg,
  RelRefArg,
  ScopedBuilder,
} from "../query/builder";
import type { FieldBuilder, FieldsRecord, RelationBuilder } from "./fields";
import type { HookHandler, HooksMap } from "./hooks";
import type { InstanceRow } from "./instance";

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
} & {
  [
    K in keyof F as F[K] extends RelationBuilder<"morphTo", boolean>
      ? `${K & string}Id` | `${K & string}Type`
      : never
  ]: string;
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
} & {
  [
    K in keyof F as F[K] extends RelationBuilder<"morphTo", boolean>
      ? `${K & string}Id` | `${K & string}Type`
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
  /**
   * Explicit model name for programmatic/additive models that discovery
   * cannot name. Discovered models take the exported const name instead.
   */
  name?: string;
  timestamps?: boolean;
  softDelete?: boolean;
  audit?: boolean;
  /**
   * Record create/update/delete lifecycle events for the audit trail.
   * NOT the same as `audit`: `audit` injects `createdBy`/`updatedBy` columns,
   * `audited` emits before/after payloads through `onModelEvent` so
   * `@kwivajs/audit` can append hash-chained events. Runtime-only (not in IR).
   */
  audited?: boolean;
  tenantField?: string;
  permission?: string;
  fillable?: string[];
  guarded?: string[];
  hidden?: string[];
  visible?: string[];
  appends?: string[];
  computed?: Record<string, (row: Record<string, unknown>) => unknown>;
  casts?: Record<string, import("./casts").CastType>;
  accessors?: import("./derived").AccessorMap;
  mutators?: import("./derived").MutatorMap;
  globalScopes?: Array<ScopeFn<F>>;
  uniques?: string[][];
  routes?: boolean;
  primaryKey?: string;
  /**
   * Optimistic-locking field: the name of an integer/version attribute
   * (e.g. `"version"`). Updates, deletes and restores then match on the
   * loaded value and raise a CONFLICT when another process changed the row.
   */
  optimisticLock?: string;
  scopes?: Record<string, ScopeFn<F>>;
  hooks?: HooksMap;
  indexes?: Array<{ columns: string[]; unique?: boolean; name?: string }>;
  /** Declarative Postgres full-text index (ADR-0020/ADR-0022). */
  search?: ModelSearchOptions;
  /**
   * Per-model REST query allowlists (ADR-0072). Same shape as the frozen
   * `ModelOptions["rest"]` IR block; absent means all declared queryable
   * fields/relations are accepted.
   */
  rest?: NonNullable<ModelOptions["rest"]>;
}

// ---------------------------------------------------------------------------
// Bound model (runtime state shared with query/, relations/, rest/)
// ---------------------------------------------------------------------------

export interface BoundModel {
  /** Bound const name (undefined until discovery or `defineModel({ name })`). */
  name: string | undefined;
  /** Derived table name (undefined until the model is bound). */
  table: string | undefined;
  ir: ModelDefinition;
  hooks: HooksMap;
  // Loose holder: scope fns are typed at the `defineModel` boundary
  // (`ScopeFn<F>`); internally they are called with a rooted builder.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  scopes: Record<string, (query: any, ...args: any[]) => unknown>;
  computed: Record<string, (row: Record<string, unknown>) => unknown>;
  casts: import("./casts").CastMap | undefined;
  accessors: import("./derived").AccessorMap | undefined;
  mutators: import("./derived").MutatorMap | undefined;
  /** Scopes applied to every root query (opt out with `withoutGlobalScopes`). */
  globalScopes: Array<(query: any) => unknown>;
  fillable: string[] | undefined;
  guarded: string[];
  tenantField: string | undefined;
  /** Opt-in audit trail (see `ModelOptionsInput.audited`). */
  audited: boolean;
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
  /** Internal: stamp the bound name + table (called by discovery). */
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
  /** FTS entry point (ADR-0020) — bound builder scoped to search mode. */
  search: QueryBuilder<F, RowOf<F>>["search"];
  /** pgvector nearest-neighbour ordering (ADR-0144). */
  nearest: QueryBuilder<F, RowOf<F>>["nearest"];
  /** pgvector distance projection (ADR-0144). */
  selectDistance: QueryBuilder<F, RowOf<F>>["selectDistance"];
  orderBy: QueryBuilder<F, RowOf<F>>["orderBy"];
  limit: QueryBuilder<F, RowOf<F>>["limit"];
  offset: QueryBuilder<F, RowOf<F>>["offset"];
  select: QueryBuilder<F, RowOf<F>>["select"];
  distinct: QueryBuilder<F, RowOf<F>>["distinct"];
  with: QueryBuilder<F, RowOf<F>>["with"];
  withTrashed: QueryBuilder<F, RowOf<F>>["withTrashed"];
  onlyTrashed: QueryBuilder<F, RowOf<F>>["onlyTrashed"];
  forUpdate: QueryBuilder<F, RowOf<F>>["forUpdate"];
  forShare: QueryBuilder<F, RowOf<F>>["forShare"];
  groupBy: QueryBuilder<F, RowOf<F>>["groupBy"];
  having: QueryBuilder<F, RowOf<F>>["having"];
  union: QueryBuilder<F, RowOf<F>>["union"];
  unionAll: QueryBuilder<F, RowOf<F>>["unionAll"];
  withCte: QueryBuilder<F, RowOf<F>>["withCte"];
  selectWindow: QueryBuilder<F, RowOf<F>>["selectWindow"];
  whereJson: QueryBuilder<F, RowOf<F>>["whereJson"];
  whereJsonContains: QueryBuilder<F, RowOf<F>>["whereJsonContains"];
  tenant(id: string): QueryBuilder<F, RowOf<F>>;
  scope(name: string, ...args: any[]): QueryBuilder<F, RowOf<F>>;
  whereRecord(record: Record<string, unknown>): QueryBuilder<F, RowOf<F>>;
  withoutGlobalScopes(): QueryBuilder<F, RowOf<F>>;
  /** Merge an observer's handlers into this model's lifecycle hooks. */
  observe(handlers: HooksMap): void;
  has(
    rel: RelRefArg<F>,
    op?: string,
    count?: number
  ): QueryBuilder<F, RowOf<F>>;
  orHas(
    rel: RelRefArg<F>,
    op?: string,
    count?: number
  ): QueryBuilder<F, RowOf<F>>;
  whereHas(
    rel: RelRefArg<F>,
    filter?: (query: QueryBuilder<any, any>) => void
  ): QueryBuilder<F, RowOf<F>>;
  orWhereHas(
    rel: RelRefArg<F>,
    filter?: (query: QueryBuilder<any, any>) => void
  ): QueryBuilder<F, RowOf<F>>;
  whereDoesntHave(
    rel: RelRefArg<F>,
    filter?: (query: QueryBuilder<any, any>) => void
  ): QueryBuilder<F, RowOf<F>>;
  orWhereDoesntHave(
    rel: RelRefArg<F>,
    filter?: (query: QueryBuilder<any, any>) => void
  ): QueryBuilder<F, RowOf<F>>;
  withCount(rel: RelRefArg<F>, alias?: string): QueryBuilder<F, RowOf<F>>;
  withAggregate(
    rel: RelRefArg<F>,
    column: string,
    fn?: "count" | "sum" | "avg" | "min" | "max",
    alias?: string
  ): QueryBuilder<F, RowOf<F>>;
  all(): Promise<Array<InstanceRow<F>>>;
  get(): Promise<Array<InstanceRow<F>>>;
  paginate(
    page?: number,
    perPage?: number
  ): Promise<{
    data: Array<InstanceRow<F>>;
    total: number;
    page: number;
    perPage: number;
    lastPage: number;
    hasMore: boolean;
  }>;
  first(): Promise<InstanceRow<F> | null>;
  firstOrFail(): Promise<InstanceRow<F>>;
  find(id: string): Promise<InstanceRow<F> | null>;
  findOrFail(id: string): Promise<InstanceRow<F>>;
  findMany(ids: string[]): Promise<Array<InstanceRow<F>>>;
  firstOrCreate(
    match: Partial<InputOf<F>>,
    extra?: Partial<InputOf<F>>
  ): Promise<InstanceRow<F>>;
  firstOrNew(
    match: Partial<InputOf<F>>,
    extra?: Partial<InputOf<F>>
  ): Promise<InstanceRow<F>>;
  updateOrCreate(
    match: Partial<InputOf<F>>,
    values: Partial<InputOf<F>>
  ): Promise<InstanceRow<F>>;
  create(input: InputOf<F>): Promise<InstanceRow<F>>;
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
  chunkById(
    size: number,
    fn: (rows: Array<InstanceRow<F>>) => void | Promise<void>
  ): Promise<void>;
  lazy(size?: number): AsyncGenerator<InstanceRow<F>>;
  cursor(): AsyncGenerator<InstanceRow<F>>;
  min(field: FieldRefArg<F>): Promise<number | null>;
  max(field: FieldRefArg<F>): Promise<number | null>;
  sum(field: FieldRefArg<F>): Promise<number | null>;
  avg(field: FieldRefArg<F>): Promise<number | null>;
  pluck<K extends keyof RowOf<F>>(
    field: FieldRefArg<F, K>
  ): Promise<Array<RowOf<F>[K]>>;
}
