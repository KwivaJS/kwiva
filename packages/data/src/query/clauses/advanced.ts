// Advanced SQL clauses on the Kysely grammar: grouping/having, compound
// selects, CTEs, window functions and JSON operators. Immutable like every
// other clause.

import type { RowOf } from "../../model/define-model";
import type { FieldsRecord } from "../../model/fields";
import { QueryBuilder } from "../builder";
import type { FieldRefArg } from "../builder";
import { fieldKey } from "../naming";
import { modelOf, stateOf } from "../state";
import { SubQuery } from "../subquery";

/** Aggregate/window function name passed to Kysely's `fn.agg`. */
export type WindowFn =
  | "row_number"
  | "rank"
  | "dense_rank"
  | "count"
  | "sum"
  | "avg"
  | "min"
  | "max";

export interface WindowOptions<F extends FieldsRecord> {
  /** Result column alias. */
  as: string;
  /** Column the aggregate reads (omit for ranking functions). */
  column?: FieldRefArg<F>;
  partitionBy?: Array<FieldRefArg<F>>;
  orderBy?: Array<{ field: FieldRefArg<F>; dir?: "asc" | "desc" }>;
}

export interface AdvancedMethods<F extends FieldsRecord, R = RowOf<F>> {
  /** Add a `group by` item. */
  groupBy<K extends keyof RowOf<F>>(ref: FieldRefArg<F, K>): this;
  /** Add a `having` predicate (same operators as `where`). */
  having<K extends keyof RowOf<F>>(
    ref: FieldRefArg<F, K>,
    op: string,
    value: unknown
  ): this;
  /** Append a `union` arm built from a sub-query. */
  union(build: (q: SubQuery) => void): this;
  /** Append a `union all` arm built from a sub-query. */
  unionAll(build: (q: SubQuery) => void): this;
  /** Prepend a common table expression (`with [recursive] name as (...)`). */
  withCte(
    name: string,
    build: (q: SubQuery) => void,
    options?: { recursive?: boolean }
  ): this;
  /** Add a window-function projection. */
  selectWindow(fn: WindowFn, options: WindowOptions<F>): this;
  /** Compare a JSON path (`#>>`) against a value. */
  whereJson<K extends keyof RowOf<F>>(
    ref: FieldRefArg<F, K>,
    path: string,
    value: unknown
  ): this;
  /** `jsonb @>` containment. */
  whereJsonContains<K extends keyof RowOf<F>>(
    ref: FieldRefArg<F, K>,
    value: unknown
  ): this;
}

/* eslint-disable @typescript-eslint/no-explicit-any */
export const advancedMethods: AdvancedMethods<any> = {
  groupBy(this: QueryBuilder<any>, ref: any): any {
    const out = this.next();
    const { key, raw } = fieldKey(modelOf(out), ref);
    (stateOf(out).groupBys ??= []).push({ field: key, raw });
    return out;
  },

  having(this: QueryBuilder<any>, ref: any, op: string, value: unknown): any {
    const out = this.next();
    const { key, raw } = fieldKey(modelOf(out), ref);
    (stateOf(out).havings ??= []).push({
      kind: "basic",
      field: key,
      op,
      value,
      raw,
    });
    return out;
  },

  union(this: QueryBuilder<any>, build: (q: SubQuery) => void): any {
    return compound(this, build, false);
  },

  unionAll(this: QueryBuilder<any>, build: (q: SubQuery) => void): any {
    return compound(this, build, true);
  },

  withCte(
    this: QueryBuilder<any>,
    name: string,
    build: (q: SubQuery) => void,
    options: { recursive?: boolean } = {}
  ): any {
    const out = this.next();
    const sub = new SubQuery();
    build(sub);
    (stateOf(out).ctes ??= []).push({
      name,
      sub: sub.toSubSelect(),
      ...(options.recursive === true ? { recursive: true } : {}),
    });
    return out;
  },

  selectWindow(this: QueryBuilder<any>, fn: WindowFn, options: any): any {
    const out = this.next();
    const column =
      options.column === undefined
        ? undefined
        : fieldKey(modelOf(out), options.column).key;
    const partitionBy = (options.partitionBy ?? []).map(
      (ref: any) => fieldKey(modelOf(out), ref).key
    );
    const orderBy = (options.orderBy ?? []).map(
      (item: { field: any; dir?: "asc" | "desc" }) => ({
        field: fieldKey(modelOf(out), item.field).key,
        dir: item.dir ?? "asc",
      })
    );
    (stateOf(out).windows ??= []).push({
      alias: options.as,
      fn,
      ...(column !== undefined ? { column } : {}),
      ...(partitionBy.length > 0 ? { partitionBy } : {}),
      ...(orderBy.length > 0 ? { orderBy } : {}),
    });
    return out;
  },

  whereJson(
    this: QueryBuilder<any>,
    ref: any,
    path: string,
    value: unknown
  ): any {
    return jsonWhere(this, ref, "eq", path, value);
  },

  whereJsonContains(this: QueryBuilder<any>, ref: any, value: unknown): any {
    return jsonWhere(this, ref, "contains", undefined, value);
  },
};

function compound(
  qb: QueryBuilder<any>,
  build: (q: SubQuery) => void,
  all: boolean
): QueryBuilder<any> {
  const out = qb.next();
  const sub = new SubQuery();
  build(sub);
  (stateOf(out).unions ??= []).push({ sub: sub.toSubSelect(), all });
  return out;
}

function jsonWhere(
  qb: QueryBuilder<any>,
  ref: any,
  op: "eq" | "ne" | "contains" | "hasKey",
  path: string | undefined,
  value: unknown
): QueryBuilder<any> {
  const out = qb.next();
  const { key, raw } = fieldKey(modelOf(out), ref);
  (stateOf(out).wheres ??= []).push({
    kind: "json",
    field: key,
    ...(path !== undefined ? { path } : {}),
    op,
    value,
    raw,
  });
  return out;
}
