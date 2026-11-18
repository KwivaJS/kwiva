// Relation-aware query actions — `has` / `whereHas` / `withCount` etc.
//
// These restrict parents by a relation (correlated sub-selects) or attach
// aggregate columns (`withCount`) — the SQL shapes live in `relations/plans`.

import { toSnakeCase } from "@kwiva/core";

import type { BoundModel, RowOf } from "../../model/define-model";
import type { FieldsRecord } from "../../model/fields";
import { targetBinding } from "../../relations/shared";
import {
  rawNodes,
  relationAggregate,
  relationInSubSelect,
  targetColumn,
  type AggregateFn,
  type SubFilter,
} from "../../relations/plans";
import { QueryBuilder, type RelRefArg } from "../builder";
import { resolveBinding, type WhereNode } from "../compiler";
import { relName } from "../naming";
import { modelOf, stateOf } from "../state";

/* eslint-disable @typescript-eslint/no-explicit-any */
type SubBuild = (query: QueryBuilder<any, any>) => void;

export interface RelationQueryMethods<F extends FieldsRecord, R = RowOf<F>> {
  /** Only rows that have at least one `rel` (optionally `op` `count`). */
  has(rel: RelRefArg<F>, op?: string, count?: number): this;
  orHas(rel: RelRefArg<F>, op?: string, count?: number): this;
  whereHas(rel: RelRefArg<F>, filter?: SubBuild): this;
  orWhereHas(rel: RelRefArg<F>, filter?: SubBuild): this;
  whereDoesntHave(rel: RelRefArg<F>, filter?: SubBuild): this;
  orWhereDoesntHave(rel: RelRefArg<F>, filter?: SubBuild): this;
  /** Attach `<rel>Count` (or `alias`) to every hydrated row. */
  withCount(rel: RelRefArg<F>, alias?: string): this;
  /** Attach a correlated aggregate (`count`/`sum`/…) over `rel`. */
  withAggregate(
    rel: RelRefArg<F>,
    column: string,
    fn?: AggregateFn,
    alias?: string
  ): this;
}

export const relationQueryMethods: RelationQueryMethods<any> = {
  has(this: QueryBuilder<any>, rel: any, op?: string, count?: number): any {
    const name = relName(rel as RelRefArg<any>);
    if (count !== undefined) {
      pushAggregate(this, name, { nodes: [] }, op ?? ">=", count, false);
    } else {
      pushSub(this, name, { nodes: [] }, false, false);
    }
    return this;
  },

  orHas(this: QueryBuilder<any>, rel: any, op?: string, count?: number): any {
    const name = relName(rel as RelRefArg<any>);
    if (count !== undefined) {
      pushAggregate(this, name, { nodes: [] }, op ?? ">=", count, true);
    } else {
      pushSub(this, name, { nodes: [] }, false, true);
    }
    return this;
  },

  whereHas(this: QueryBuilder<any>, rel: any, filter?: SubBuild): any {
    pushSub(
      this,
      relName(rel as RelRefArg<any>),
      captureFilter(modelOf(this), rel, filter),
      false,
      false
    );
    return this;
  },

  orWhereHas(this: QueryBuilder<any>, rel: any, filter?: SubBuild): any {
    pushSub(
      this,
      relName(rel as RelRefArg<any>),
      captureFilter(modelOf(this), rel, filter),
      false,
      true
    );
    return this;
  },

  whereDoesntHave(this: QueryBuilder<any>, rel: any, filter?: SubBuild): any {
    pushSub(
      this,
      relName(rel as RelRefArg<any>),
      captureFilter(modelOf(this), rel, filter),
      true,
      false
    );
    return this;
  },

  orWhereDoesntHave(this: QueryBuilder<any>, rel: any, filter?: SubBuild): any {
    pushSub(
      this,
      relName(rel as RelRefArg<any>),
      captureFilter(modelOf(this), rel, filter),
      true,
      true
    );
    return this;
  },

  withCount(this: QueryBuilder<any>, rel: any, alias?: string): any {
    const name = relName(rel as RelRefArg<any>);
    const agg = relationAggregate(modelOf(this), name, { nodes: [] });
    attachCount(this, alias ?? `${name}Count`, agg);
    return this;
  },

  withAggregate(
    this: QueryBuilder<any>,
    rel: any,
    column: string,
    fn: AggregateFn = "count",
    alias?: string
  ): any {
    const name = relName(rel as RelRefArg<any>);
    const bound = modelOf(this);
    const target =
      column === "*" ? undefined : targetColumn(bound, name, column);
    const agg = relationAggregate(bound, name, { nodes: [] }, fn, target);
    const fallback =
      column === "*" ? `${name}Count` : `${name}${cap(fn)}${cap(column)}`;
    attachCount(this, alias ?? fallback, agg);
    return this;
  },
};

function pushSub(
  host: QueryBuilder<any>,
  name: string,
  filter: SubFilter,
  negate: boolean,
  or: boolean
): void {
  const bound = modelOf(host);
  const plan = relationInSubSelect(bound, name, filter);
  const node: WhereNode = {
    kind: "inSubquery",
    field: plan.field,
    sub: plan.sub,
    negate,
    raw: false,
  };
  stateOf(host).wheres.push(
    or ? { kind: "bool", connector: "or", node } : node
  );
}

function pushAggregate(
  host: QueryBuilder<any>,
  name: string,
  filter: SubFilter,
  op: string,
  value: number,
  or: boolean
): void {
  const node: WhereNode = {
    kind: "aggregate",
    op,
    agg: relationAggregate(modelOf(host), name, filter),
    value,
  };
  stateOf(host).wheres.push(
    or ? { kind: "bool", connector: "or", node } : node
  );
}

/** Run a `whereHas` callback against the target model's builder. */
function captureFilter(
  bound: BoundModel,
  rel: RelRefArg<any>,
  filter?: SubBuild
): SubFilter {
  if (filter === undefined) return { nodes: [] };
  const name = relName(rel);
  const { target } = targetBinding(bound, name);
  const child = new QueryBuilder<any>(target);
  filter(child);
  const state = stateOf(child);
  return {
    nodes: rawNodes(state.wheres, resolveBinding(target).columns),
    ...(state.withTrashedFlag === true ? { withTrashed: true } : {}),
    ...(state.tenantId !== undefined ? { tenantId: state.tenantId } : {}),
  };
}

function attachCount(
  host: QueryBuilder<any>,
  key: string,
  agg: ReturnType<typeof relationAggregate>
): void {
  const state = stateOf(host);
  state.withCounts = [
    ...(state.withCounts ?? []),
    { column: toSnakeCase(key), key, agg },
  ];
}

function cap(text: string): string {
  return text.length === 0 ? text : text[0]!.toUpperCase() + text.slice(1);
}
