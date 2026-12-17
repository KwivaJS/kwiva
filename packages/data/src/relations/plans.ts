// Query-side relation plans — SQL shapes for `has` / `whereHas` / `withCount`.
//
// The loader (`relations/*`) answers "give me the rows"; this module answers
// "restrict or count parents by a relation" via correlated sub-selects the
// grammar compiles. Conventions mirror the loaders exactly so an eager load
// and a `has` agree on columns.

import pluralize from "pluralize";

import type { RelationDefinition } from "@kwivajs/core";

import { boundOf, type BoundModel } from "../model/define-model";
import { tenantFieldOf } from "../model/concerns/partition";
import { resolveModel } from "../model/register";
import { resolveBinding, type AggregateSpec } from "../query/compiler";
import type { SubSelect, WhereNode, WithFilter } from "../query/compiler";
import { columnName, fkColumn } from "../query/naming";
import {
  inverseFkColumn,
  pivotOf,
  pkFieldOf,
  tableOf,
  targetBinding,
} from "./shared";

/** Raw predicates + scope flags captured from a relation sub-builder. */
export type SubFilter = WithFilter;

export type AggregateFn = "count" | "sum" | "avg" | "min" | "max";

interface DirectPlan {
  table: string;
  /** column the sub-select returns / the aggregate correlates on. */
  innerCol: string;
  /** parent-side correlation column (qualified for aggregates). */
  outerCol: string;
  /** parent-side field key the IN sub-select compares against. */
  outerField: string;
  wheres: WhereNode[];
}

/** `article.title` — Kysely parses qualified refs in `whereRef`. */
function qualified(table: string, column: string): string {
  return `${table}.${column}`;
}

function parentPk(bound: BoundModel): { field: string; column: string } {
  const field = pkFieldOf(bound);
  return { field, column: columnName(field) };
}

function scopeWheres(
  target: BoundModel,
  filter: SubFilter,
  extra: WhereNode[] = []
): WhereNode[] {
  const wheres = [...extra];
  if (target.ir.options.softDelete === true && filter.withTrashed !== true) {
    wheres.push({
      kind: "null",
      field: "deleted_at",
      negate: false,
      raw: true,
    });
  }
  if (filter.tenantId !== undefined) {
    const tenantField = tenantFieldOf(target.ir);
    if (tenantField !== undefined) {
      const column =
        resolveBinding(target).columns.get(tenantField) ??
        columnName(tenantField);
      wheres.push({
        kind: "basic",
        field: column,
        op: "=",
        value: filter.tenantId,
        raw: true,
      });
    }
  }
  return [...wheres, ...filter.nodes];
}

/** Build the correlated plan for the direct relation kinds. */
function directPlan(
  bound: BoundModel,
  relName: string,
  rel: RelationDefinition,
  target: BoundModel,
  filter: SubFilter
): DirectPlan {
  const parent = parentPk(bound);
  if (rel.type === "belongsTo") {
    const targetPk = columnName(pkFieldOf(target));
    return {
      table: tableOf(target),
      innerCol: targetPk,
      outerCol: fkColumn(relName),
      outerField: `${relName}Id`,
      wheres: scopeWheres(target, filter),
    };
  }
  if (rel.type === "hasMany" || rel.type === "hasOne") {
    return {
      table: tableOf(target),
      innerCol: inverseFkColumn(bound, target, relName),
      outerCol: parent.column,
      outerField: parent.field,
      wheres: scopeWheres(target, filter),
    };
  }
  if (rel.type === "morphMany") {
    const morphName = rel.morphName ?? relName;
    return {
      table: tableOf(target),
      innerCol: fkColumn(morphName),
      outerCol: parent.column,
      outerField: parent.field,
      wheres: scopeWheres(target, filter, [
        {
          kind: "basic",
          field: `${columnName(morphName)}_type`,
          op: "=",
          value: bound.name ?? tableOf(bound),
          raw: true,
        },
      ]),
    };
  }
  const pivot = pivotOf(bound, target, rel, relName);
  if (rel.type === "morphToMany") {
    const morphName = rel.morphName ?? relName;
    return {
      table: pivot.table,
      innerCol: pivot.parentCol,
      outerCol: parent.column,
      outerField: parent.field,
      wheres: [
        {
          kind: "basic",
          field: `${columnName(morphName)}_type`,
          op: "=",
          value: bound.name ?? tableOf(bound),
          raw: true,
        },
        targetInSubquery(target, pivot.targetCol, filter),
      ],
    };
  }
  return {
    table: pivot.table,
    innerCol: pivot.parentCol,
    outerCol: parent.column,
    outerField: parent.field,
    wheres: [targetInSubquery(target, pivot.targetCol, filter)],
  };
}

/**
 * Pivot target scoping: only pivot rows whose target survives the target's
 * soft-delete/tenant scope (and any `whereHas`/`.with()` constraints) count.
 */
function targetInSubquery(
  target: BoundModel,
  targetCol: string,
  filter: SubFilter
): WhereNode {
  return {
    kind: "inSubquery",
    field: targetCol,
    sub: {
      table: tableOf(target),
      selects: [{ field: columnName(pkFieldOf(target)), raw: true }],
      wheres: scopeWheres(target, filter),
      orderBys: [],
    },
    negate: false,
    raw: true,
  };
}

/** IN sub-select + the parent-side field it filters (`has`/`whereHas`). */
export interface RelationSubSelect {
  sub: SubSelect;
  /** parent field key the IN predicate compares against. */
  field: string;
}

/**
 * IN sub-select returning parent-matching keys (used by `has`/`whereHas`).
 * Through relations nest a second sub-select on the target table.
 */
export function relationInSubSelect(
  bound: BoundModel,
  relName: string,
  filter: SubFilter
): RelationSubSelect {
  const { rel, target } = resolvePlanTarget(bound, relName);
  if (rel.type === "hasOneThrough" || rel.type === "hasManyThrough") {
    const through = requireThrough(rel);
    const throughPkCol = columnName(pkFieldOf(through));
    const firstCol =
      rel.firstKey ?? fkColumn(pluralize.singular(tableOf(bound)));
    const secondCol =
      rel.secondKey ?? fkColumn(pluralize.singular(tableOf(through)));
    const targetSub: SubSelect = {
      table: tableOf(target),
      selects: [{ field: secondCol, raw: true }],
      wheres: scopeWheres(target, filter),
      orderBys: [],
    };
    return {
      field: parentPk(bound).field,
      sub: {
        table: tableOf(through),
        selects: [{ field: firstCol, raw: true }],
        wheres: [
          {
            kind: "inSubquery",
            field: throughPkCol,
            sub: targetSub,
            negate: false,
            raw: true,
          },
        ],
        orderBys: [],
      },
    };
  }
  const plan = directPlan(bound, relName, rel, target, filter);
  return {
    field: plan.outerField,
    sub: {
      table: plan.table,
      selects: [{ field: plan.innerCol, raw: true }],
      wheres: plan.wheres,
      orderBys: [],
    },
  };
}

/** Correlated aggregate (used by `withCount`, `withAggregate`, `has(rel,op,n)`). */
export function relationAggregate(
  bound: BoundModel,
  relName: string,
  filter: SubFilter,
  fn: AggregateFn = "count",
  column?: string
): AggregateSpec {
  const { rel, target } = resolvePlanTarget(bound, relName);
  if (rel.type === "hasOneThrough" || rel.type === "hasManyThrough") {
    throw new Error(
      `aggregate over through relation "${relName}" is not supported`
    );
  }
  const plan = directPlan(bound, relName, rel, target, filter);
  return {
    fn,
    table: plan.table,
    ...(column === undefined ? {} : { column }),
    innerRef: qualified(plan.table, plan.innerCol),
    outerRef: qualified(tableOf(bound), plan.outerCol),
    wheres: plan.wheres,
  };
}

/** Reject `morphTo` early: a query-side predicate needs one static table. */
function resolvePlanTarget(
  bound: BoundModel,
  relName: string
): { rel: RelationDefinition; target: BoundModel } {
  if (bound.ir.relations[relName]?.type === "morphTo")
    throw new Error(
      `relation "${relName}" is morphTo — per-row owner type cannot be filtered in SQL`
    );
  return targetBinding(bound, relName);
}

/** Resolve a target field key to its column (for `withAggregate`). */
export function targetColumn(
  bound: BoundModel,
  relName: string,
  field: string
): string {
  const { target } = targetBinding(bound, relName);
  const binding = resolveBinding(target);
  return binding.columns.get(field) ?? columnName(field);
}

/** Rewrite a child query's field-keyed predicates to raw columns. */
export function rawNodes(
  nodes: WhereNode[],
  columns: Map<string, string>
): WhereNode[] {
  return nodes.map((node) => rawNode(node, columns));
}

function rawNode(node: WhereNode, columns: Map<string, string>): WhereNode {
  switch (node.kind) {
    case "basic":
    case "in":
    case "null":
    case "between":
      return {
        ...node,
        field: columns.get(node.field) ?? columnName(node.field),
        raw: true,
      };
    case "subquery":
    case "inSubquery":
      return {
        ...node,
        field: columns.get(node.field) ?? columnName(node.field),
        raw: true,
      };
    case "aggregate":
      return node;
    case "bool":
      return { ...node, node: rawNode(node.node, columns) };
    case "group":
      return { ...node, nodes: rawNodes(node.nodes, columns) };
    default:
      return node;
  }
}

function requireThrough(rel: RelationDefinition): BoundModel {
  const through = boundOf(resolveModel(rel.throughModel ?? ""));
  if (through === undefined || through.table === undefined) {
    throw new Error(
      `through model "${rel.throughModel ?? ""}" is not registered`
    );
  }
  return through;
}
