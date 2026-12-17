// Fluent → Kysely compiler (kysely-pglite-bunsql.md D6/D7).
//
// Field refs are translated camelCase → snake_case BEFORE reaching Kysely;
// raw column strings pass through. Tenant + soft-delete scopes inject here.
// Kysely *types* only in this file (runtime stays in `dialect/`).
//
// The grammar (state → Kysely builder) lives in `grammars/pg.ts`; execution
// + error mapping live in `processors/`. This module owns the shared types
// and model→binding resolution, and is the stable import path for both.

import type { Kysely } from "kysely";

import type { FieldKind, ModelDefinition } from "@kwivajs/core";

import type { BoundModel } from "../model/define-model";
import { primaryKeyField, tenantFieldOf } from "../model/concerns/partition";
import { tableColumns } from "./naming";

export type Operator =
  "=" | ">" | "<" | ">=" | "<=" | "<>" | "!=" | "like" | "ilike";

export type WhereNode =
  | { kind: "basic"; field: string; op: string; value: unknown; raw: boolean }
  | {
      kind: "in";
      field: string;
      values: unknown[];
      negate: boolean;
      raw: boolean;
    }
  | { kind: "null"; field: string; negate: boolean; raw: boolean }
  | { kind: "between"; field: string; from: unknown; to: unknown; raw: boolean }
  | { kind: "bool"; connector: "and" | "or"; node: WhereNode }
  | { kind: "group"; connector: "and" | "or"; nodes: WhereNode[] }
  | {
      kind: "subquery";
      field: string;
      op: string;
      sub: SubSelect;
      raw: boolean;
    }
  | {
      kind: "inSubquery";
      field: string;
      sub: SubSelect;
      negate: boolean;
      raw: boolean;
    }
  | { kind: "aggregate"; op: string; agg: AggregateSpec; value: unknown }
  | {
      kind: "json";
      field: string;
      /** Dotted path for `#>>` extraction (eq/ne). */
      path?: string;
      op: "contains" | "eq" | "ne" | "hasKey";
      value: unknown;
      raw: boolean;
    };

/** Correlated aggregate (`withCount` / `has(rel, op, n)` / `withAggregate`). */
export interface AggregateSpec {
  fn: "count" | "sum" | "avg" | "min" | "max";
  /** Table the aggregate reads (target or pivot). */
  table: string;
  /** Column aggregated; omitted for `count(*)`. */
  column?: string;
  /** Fully-qualified inner correlation column (e.g. `comments.post_id`). */
  innerRef: string;
  /** Fully-qualified outer column (e.g. `posts.id`). */
  outerRef: string;
  /** Extra (raw) predicates inside the aggregate. */
  wheres: WhereNode[];
}

/** A `withCount` select: `(subquery) as column`, re-keyed on row hydration. */
export interface CountSpec {
  /** SQL alias (snake_case). */
  column: string;
  /** CamelCase key attached to the hydrated row. */
  key: string;
  agg: AggregateSpec;
}

export interface OrderSpec {
  field: string;
  dir: "asc" | "desc";
  raw: boolean;
}

export interface SelectSpec {
  field: string;
  raw: boolean;
}

/**
 * FTS node carried on query state (ADR-0020 D3). Set by `.search()`, consumed
 * by the Postgres grammar. `term` is always bound as a query parameter.
 */
export interface SearchState {
  term: string;
  language?: string;
  includeRank?: boolean;
  includeSnippet?: boolean;
}

/** pgvector distance metric (ADR-0144). */
export type VectorMetric = "cosine" | "l2" | "ip";

/** `.nearest(field, embedding, opts)` state (ADR-0144). */
export interface NearestState {
  /** camelCase vector field name. */
  field: string;
  embedding: number[];
  metric: VectorMetric;
  /** Default row cap applied only when the query has no explicit limit. */
  limit?: number;
}

/** `.selectDistance(field, embedding, { as })` projection (ADR-0144). */
export interface DistanceSelect {
  field: string;
  embedding: number[];
  metric: VectorMetric;
  /** Quoted SQL alias (camelCase survives into hydration). */
  as: string;
}

export interface SubSelect {
  table: string;
  selects: SelectSpec[];
  wheres: WhereNode[];
  orderBys: OrderSpec[];
  limitValue?: number;
}

/** Constraints captured from a relation sub-builder (`whereHas` / `.with()`). */
export interface WithFilter {
  nodes: WhereNode[];
  withTrashed?: boolean;
  tenantId?: string;
}

/** One eager-load entry: the relation path plus its optional constraints. */
export interface WithSpec {
  path: string;
  filter?: WithFilter;
}

export interface JoinSpec {
  table: string;
  kind: "inner" | "left";
  left: string;
  leftRaw: boolean;
  right: string;
}

/** A `group by` item (field key or raw column). */
export interface GroupSpec {
  field: string;
  raw: boolean;
}

/** A compound-select arm (`union` / `union all`). */
export interface UnionSpec {
  sub: SubSelect;
  all: boolean;
}

/** A common table expression (`with` / `with recursive`). */
export interface CteSpec {
  name: string;
  sub: SubSelect;
  recursive?: boolean;
}

/** One window-function projection: `fn(col) over (partition by … order by …)`. */
export interface WindowSpec {
  alias: string;
  fn: string;
  column?: string;
  partitionBy?: string[];
  orderBy?: Array<{ field: string; dir: "asc" | "desc" }>;
}

export interface QueryState {
  wheres: WhereNode[];
  orderBys: OrderSpec[];
  limitValue?: number;
  offsetValue?: number;
  selects?: SelectSpec[];
  distinctFlag?: boolean;
  withs: WithSpec[];
  joins: JoinSpec[];
  withTrashedFlag?: boolean;
  onlyTrashedFlag?: boolean;
  tenantId?: string;
  withCounts?: CountSpec[];
  /** Set once global scopes have been merged into this state. */
  globalsApplied?: boolean;
  /** `withoutGlobalScopes()` opt-out. */
  globalsDisabled?: boolean;
  /** Full-text search mode (ADR-0020). */
  search?: SearchState;
  /** Nearest-neighbour ordering and hybrid RRF input (ADR-0144). */
  nearest?: NearestState;
  /** Distance projections selected alongside the row (ADR-0144). */
  distanceSelects?: DistanceSelect[];
  /** Row-locking mode applied to the compiled select. */
  lockMode?: "update" | "share";
  /** `group by` items. */
  groupBys?: GroupSpec[];
  /** `having` predicates (same node language as `where`). */
  havings?: WhereNode[];
  /** Compound-select arms applied before order/limit. */
  unions?: UnionSpec[];
  /** Common table expressions applied before the main select. */
  ctes?: CteSpec[];
  /** Window-function projections added to the select list. */
  windows?: WindowSpec[];
}

export function emptyState(): QueryState {
  return { wheres: [], orderBys: [], withs: [], joins: [] };
}

export interface ResolvedBinding {
  table: string;
  /** field key (camelCase incl. FK aliases) → column. */
  columns: Map<string, string>;
  /** column → field key (hydration inverse). */
  fields: Map<string, string>;
  /** column → field kind (JS normalization). */
  kinds: Map<string, import("@kwivajs/core").FieldKind>;
  softDeleteColumn: string | undefined;
  tenantColumn: string | undefined;
  /** Primary-key field name (the single resolver). */
  pkField: string;
  /** Primary-key column name. */
  pkColumn: string;
  /** The bound model behind this binding (global scopes; synthesized subs omit it). */
  bound?: BoundModel;
}

const kindCache = new WeakMap<ModelDefinition, Map<string, FieldKind>>();

/** column → field kind, cached per compiled IR. */
function kindsOf(ir: ModelDefinition): Map<string, FieldKind> {
  const cached = kindCache.get(ir);
  if (cached !== undefined) return cached;
  const kinds = new Map<string, FieldKind>();
  for (const field of Object.values(ir.fields))
    kinds.set(field.column, field.kind);
  kindCache.set(ir, kinds);
  return kinds;
}

/** Resolve a bound model to table + column maps (throws when unregistered). */
export function resolveBinding(bound: BoundModel): ResolvedBinding {
  if (bound.table === undefined || bound.name === undefined) {
    throw new Error(
      "model is not registered — boot the app or pass `name` to defineModel before querying"
    );
  }
  const maps = tableColumns(bound.ir);
  const pkField = primaryKeyField(bound.ir);
  const kinds = kindsOf(bound.ir);
  const tenantField = tenantFieldOf(bound.ir);
  return {
    bound,
    table: bound.table,
    columns: maps.byField,
    fields: maps.byColumn,
    kinds,
    softDeleteColumn: bound.ir.options.softDelete ? "deleted_at" : undefined,
    tenantColumn:
      tenantField !== undefined ? maps.byField.get(tenantField) : undefined,
    pkField,
    pkColumn: maps.byField.get(pkField) ?? pkField,
  };
}

export { compileSelect, compileWriteBase } from "./grammars/pg";
export { executeMapped, runSelect, setQueryListener } from "./processors";
