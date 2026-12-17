// Relation-aware query actions — `has` / `whereHas` / `withCount` etc.
//
// These restrict parents by a relation (correlated sub-selects) or attach
// aggregate columns (`withCount`) — the SQL shapes live in `relations/plans`.

import { toSnakeCase } from "@kwivajs/core";

import type { BoundModel, RowOf } from "../../model/define-model";
import type { FieldsRecord } from "../../model/fields";
import { captureSubFilter } from "../../relations/constraints";
import { pathTarget } from "../../relations/shared";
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
    const out = this.next();
    const name = relName(rel as RelRefArg<any>);
    const filter = hostFilter(out, name);
    if (count !== undefined) {
      pushAggregate(out, name, filter, op ?? ">=", count, false);
    } else {
      pushSub(out, name, filter, false, false);
    }
    return out;
  },

  orHas(this: QueryBuilder<any>, rel: any, op?: string, count?: number): any {
    const out = this.next();
    const name = relName(rel as RelRefArg<any>);
    const filter = hostFilter(out, name);
    if (count !== undefined) {
      pushAggregate(out, name, filter, op ?? ">=", count, true);
    } else {
      pushSub(out, name, filter, false, true);
    }
    return out;
  },

  whereHas(this: QueryBuilder<any>, rel: any, filter?: SubBuild): any {
    const out = this.next();
    pushSub(
      out,
      relName(rel as RelRefArg<any>),
      captureFilter(out, rel, filter),
      false,
      false
    );
    return out;
  },

  orWhereHas(this: QueryBuilder<any>, rel: any, filter?: SubBuild): any {
    const out = this.next();
    pushSub(
      out,
      relName(rel as RelRefArg<any>),
      captureFilter(out, rel, filter),
      false,
      true
    );
    return out;
  },

  whereDoesntHave(this: QueryBuilder<any>, rel: any, filter?: SubBuild): any {
    const out = this.next();
    pushSub(
      out,
      relName(rel as RelRefArg<any>),
      captureFilter(out, rel, filter),
      true,
      false
    );
    return out;
  },

  orWhereDoesntHave(this: QueryBuilder<any>, rel: any, filter?: SubBuild): any {
    const out = this.next();
    pushSub(
      out,
      relName(rel as RelRefArg<any>),
      captureFilter(out, rel, filter),
      true,
      true
    );
    return out;
  },

  withCount(this: QueryBuilder<any>, rel: any, alias?: string): any {
    const out = this.next();
    const name = relName(rel as RelRefArg<any>);
    const agg = relationAggregate(modelOf(out), name, hostFilter(out, name));
    attachCount(out, alias ?? `${name}Count`, agg);
    return out;
  },

  withAggregate(
    this: QueryBuilder<any>,
    rel: any,
    column: string,
    fn: AggregateFn = "count",
    alias?: string
  ): any {
    const out = this.next();
    const name = relName(rel as RelRefArg<any>);
    const bound = modelOf(out);
    const target =
      column === "*" ? undefined : targetColumn(bound, name, column);
    const agg = relationAggregate(
      bound,
      name,
      hostFilter(out, name),
      fn,
      target
    );
    const fallback =
      column === "*" ? `${name}Count` : `${name}${cap(fn)}${cap(column)}`;
    attachCount(out, alias ?? fallback, agg);
    return out;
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

/** Filter carrying the target's global scopes + the host query's tenant. */
function hostFilter(host: QueryBuilder<any>, name: string): SubFilter {
  const tenantId = stateOf(host).tenantId;
  return {
    nodes: globalScopeNodes(pathTarget(modelOf(host), name)),
    ...(tenantId !== undefined ? { tenantId } : {}),
  };
}

/**
 * The target's global-scope predicates as raw column nodes.
 *
 * `relations/plans` applies soft-delete and tenant scopes but not global
 * scopes; eager loading goes through `scopedState` and does. Building the
 * scope nodes from a throwaway builder keeps this module off `query/globals`
 * (builder → relations-query → globals → builder would be a runtime cycle).
 */
function globalScopeNodes(target: BoundModel): WhereNode[] {
  if (target.globalScopes.length === 0) return [];
  let builder = new QueryBuilder<any>(target).asMutable();
  for (const scope of target.globalScopes) {
    const next = scope(builder);
    // Clauses may be immutable (return a new builder); keep the latest one
    // and keep it mutable for the next scope's block-style body.
    if (next instanceof QueryBuilder) builder = next.asMutable();
  }
  return rawNodes(stateOf(builder).wheres, resolveBinding(target).columns);
}

/** Run a `whereHas` callback against the target model's builder. */
function captureFilter(
  host: QueryBuilder<any>,
  rel: RelRefArg<any>,
  filter?: SubBuild
): SubFilter {
  const bound = modelOf(host);
  const name = relName(rel);
  const target = pathTarget(bound, name);
  const child = new QueryBuilder<any>(target).asMutable();
  const returned = filter?.(child) as unknown;
  // Expression-bodied callbacks return the next builder under immutable
  // chaining; block-bodied ones mutate `child` and return nothing.
  const constrained = returned instanceof QueryBuilder ? returned : child;
  const captured: SubFilter =
    filter === undefined
      ? { nodes: [] }
      : captureSubFilter(target, stateOf(constrained));
  const hostTenant = stateOf(host).tenantId;
  const tenant: SubFilter =
    captured.tenantId === undefined && hostTenant !== undefined
      ? { ...captured, tenantId: hostTenant }
      : captured;
  return {
    ...tenant,
    nodes: [...globalScopeNodes(target), ...tenant.nodes],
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
