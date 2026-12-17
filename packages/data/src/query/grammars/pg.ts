// Postgres grammar — fluent query state → Kysely builder (kysely-pglite-bunsql.md D6/D7).
//
// `AnyQb` is the single dynamic-SQL boundary: table/column names are runtime
// strings Kysely's static generics cannot see. All dynamic query construction
// funnels through it; public types never leak it (coding-standard rule 3).

/* eslint-disable @typescript-eslint/no-explicit-any */
import type { Kysely } from "kysely";

import { sql } from "../../dialect/kysely";
import type {
  AggregateSpec,
  QueryState,
  ResolvedBinding,
  SubSelect,
  WhereNode,
} from "../compiler";
import { applySearch } from "./search";
import { applyDistanceSelects, applyVectorOrder } from "./vector";
import { foldGroup, subBinding } from "./helpers";

type AnyQb = any;

type AnyDb = Kysely<Record<string, Record<string, unknown>>>;

function columnOf(
  binding: ResolvedBinding,
  field: string,
  raw: boolean
): string {
  if (raw) return field;
  const column = binding.columns.get(field);
  if (column === undefined) throw new Error(`unknown field "${field}"`);
  return column;
}

function applyNodes(
  qb: AnyQb,
  binding: ResolvedBinding,
  nodes: WhereNode[],
  buildSub: (sub: SubSelect) => AnyQb
): AnyQb {
  if (nodes.length === 0) return qb;
  return qb.where((eb: AnyQb) => combine(eb, binding, nodes, buildSub));
}

/** Fold a node list left-assoc (`bool` nodes carry their own connector). */
function combine(
  eb: AnyQb,
  binding: ResolvedBinding,
  nodes: WhereNode[],
  buildSub: (sub: SubSelect) => AnyQb
): AnyQb {
  let acc: AnyQb | undefined = undefined;
  for (const node of nodes) {
    const connector = node.kind === "bool" ? node.connector : "and";
    const next =
      node.kind === "bool"
        ? toExpr(eb, binding, node.node, buildSub)
        : toExpr(eb, binding, node, buildSub);
    acc =
      acc === undefined
        ? next
        : connector === "or"
          ? eb.or([acc, next])
          : eb.and([acc, next]);
  }
  return acc;
}

/** One node → boolean expression (groups parenthesize via eb.and/or). */
function toExpr(
  eb: AnyQb,
  binding: ResolvedBinding,
  node: WhereNode,
  buildSub: (sub: SubSelect) => AnyQb
): AnyQb {
  switch (node.kind) {
    case "basic": {
      const column = columnOf(binding, node.field, node.raw);
      if (node.value === null) {
        return eb(
          eb.ref(column),
          node.op === "<>" || node.op === "!=" ? "is not" : "is",
          null
        );
      }
      return eb(eb.ref(column), node.op, node.value);
    }
    case "in":
      if (node.values.length === 0) {
        return eb.val(node.negate);
      }
      return eb(
        eb.ref(columnOf(binding, node.field, node.raw)),
        node.negate ? "not in" : "in",
        node.values
      );
    case "null":
      return eb(
        eb.ref(columnOf(binding, node.field, node.raw)),
        node.negate ? "is not" : "is",
        null
      );
    case "between":
      return eb.between(
        eb.ref(columnOf(binding, node.field, node.raw)),
        node.from,
        node.to
      );
    case "bool":
      return toExpr(eb, binding, node.node, buildSub);
    case "group": {
      const children = node.nodes.flatMap((child) =>
        child.kind === "bool"
          ? [{ connector: child.connector, node: child.node }]
          : [{ connector: node.connector as "and" | "or", node: child }]
      );
      const exprs = children.map((c) => ({
        connector: c.connector,
        expr: toExpr(eb, binding, c.node, buildSub),
      }));
      return foldGroup(eb, exprs);
    }
    case "subquery": {
      const column = columnOf(binding, node.field, node.raw);
      return eb(eb.ref(column), node.op, buildSub(node.sub));
    }
    case "inSubquery":
      return eb(
        eb.ref(columnOf(binding, node.field, node.raw)),
        node.negate ? "not in" : "in",
        buildSub(node.sub)
      );
    case "aggregate":
      return eb(buildAggregate(eb, node.agg), node.op, node.value);
    case "json":
      return jsonExpr(eb, binding, node);
  }
}

/** JSON path/containment predicate (`#>>`, `@>`, `?`). */
function jsonExpr(
  eb: AnyQb,
  binding: ResolvedBinding,
  node: Extract<WhereNode, { kind: "json" }>
): AnyQb {
  const column = columnOf(binding, node.field, node.raw);
  if (node.op === "contains") {
    // Bind the object itself: casting a pre-stringified value to jsonb
    // double-encodes it on Bun.
    return eb(sql`${eb.ref(column)} @> ${node.value}::jsonb`, "=", true);
  }
  if (node.op === "hasKey") {
    return eb(sql`${eb.ref(column)} ? ${String(node.value)}`, "=", true);
  }
  const path = `{${(node.path ?? "")
    .split(".")
    .filter((part) => part !== "")
    .join(",")}}`;
  return eb(
    sql`${eb.ref(column)} #>> ${path}::text[]`,
    node.op === "eq" ? "=" : "<>",
    String(node.value)
  );
}

/** Correlated aggregate expression: `(select fn(col) from t where inner = outer)` */
function buildAggregate(eb: AnyQb, agg: AggregateSpec): AnyQb {
  const binding = subBinding(agg.table);
  let q: AnyQb = eb
    .selectFrom(agg.table)
    .select((sel: AnyQb) => {
      const expr =
        agg.column === undefined
          ? sel.fn.countAll()
          : sel.fn[agg.fn](sel.ref(agg.column));
      return expr.as("__agg");
    })
    .whereRef(agg.innerRef, "=", agg.outerRef);
  q = applyNodes(q, binding, agg.wheres, (sub) => buildSubSelectRef(eb, sub));
  return q;
}

/** Build a sub-select query (explicit table, all refs raw). */
function buildSubSelect(db: AnyDb, sub: SubSelect): AnyQb {
  return buildSubSelectRef(db, sub);
}

/** Sub-select off any query/expression builder (outer or inner). */
function buildSubSelectRef(db: AnyQb, sub: SubSelect): AnyQb {
  const binding = subBinding(sub.table);
  const nested = (inner: SubSelect): AnyQb => buildSubSelectRef(db, inner);
  let q: AnyQb = db.selectFrom(sub.table);
  q =
    sub.selects.length > 0
      ? q.select(sub.selects.map((s) => s.field))
      : q.selectAll();
  q = applyNodes(q, binding, sub.wheres, nested);
  for (const o of sub.orderBys) q = q.orderBy(o.field, o.dir);
  if (sub.limitValue !== undefined) q = q.limit(sub.limitValue);
  return q;
}

function applyScopes(
  qb: AnyQb,
  binding: ResolvedBinding,
  state: QueryState
): AnyQb {
  let out = qb;
  if (binding.softDeleteColumn !== undefined) {
    if (state.onlyTrashedFlag === true)
      out = out.where(binding.softDeleteColumn, "is not", null);
    else if (state.withTrashedFlag !== true)
      out = out.where(binding.softDeleteColumn, "is", null);
  }
  if (binding.tenantColumn !== undefined && state.tenantId !== undefined) {
    out = out.where(binding.tenantColumn, "=", state.tenantId);
  }
  return out;
}

/** Wrap the query creator with the state's CTEs, if any. */
function withCtes(db: AnyQb, state: QueryState): AnyQb {
  let source: AnyQb = db;
  for (const cte of state.ctes ?? []) {
    const method = cte.recursive === true ? "withRecursive" : "with";
    source = source[method](cte.name, (qb: AnyQb) =>
      buildSubSelectRef(qb, cte.sub)
    );
  }
  return source;
}

/** Select list: fields/all, distinct, correlated counts, then windows. */
function applySelections(
  qb: AnyQb,
  binding: ResolvedBinding,
  state: QueryState
): AnyQb {
  let out = qb;
  if (state.selects !== undefined) {
    const cols = state.selects.map((s) =>
      s.raw ? s.field : columnOf(binding, s.field, false)
    );
    out = out.select(cols);
    if (state.distinctFlag === true) out = out.distinct();
  } else if (state.distinctFlag === true) {
    out = out.selectAll().distinct();
  } else {
    out = out.selectAll();
  }
  for (const count of state.withCounts ?? []) {
    out = out.select((eb: AnyQb) =>
      buildAggregate(eb, count.agg).as(count.column)
    );
  }
  out = applyDistanceSelects(out, binding, state);
  for (const window of state.windows ?? []) {
    out = out.select((eb: AnyQb) => windowExpr(eb, binding, window));
  }
  return out;
}

/** One window projection with partition/order and int-cast ranking. */
function windowExpr(
  eb: AnyQb,
  binding: ResolvedBinding,
  window: NonNullable<QueryState["windows"]>[number]
): AnyQb {
  const fn =
    window.column === undefined
      ? eb.fn.agg(window.fn)
      : eb.fn.agg(window.fn, [eb.ref(columnOf(binding, window.column, false))]);
  const over = fn.over((ob: AnyQb) => {
    let current = ob;
    for (const part of window.partitionBy ?? [])
      current = current.partitionBy(columnOf(binding, part, false));
    for (const item of window.orderBy ?? [])
      current = current.orderBy(columnOf(binding, item.field, false), item.dir);
    return current;
  });
  // Ranking functions return int8; Bun yields int8 as text.
  const ranked =
    window.fn === "row_number" ||
    window.fn === "rank" ||
    window.fn === "dense_rank";
  return ranked ? sql`${over}::int`.as(window.alias) : over.as(window.alias);
}

/** group by / having. */
function applyGrouping(
  qb: AnyQb,
  binding: ResolvedBinding,
  state: QueryState,
  buildSub: (sub: SubSelect) => AnyQb
): AnyQb {
  let out = qb;
  for (const group of state.groupBys ?? []) {
    out = out.groupBy(
      group.raw ? group.field : columnOf(binding, group.field, false)
    );
  }
  if ((state.havings ?? []).length > 0) {
    out = out.having((eb: AnyQb) =>
      combine(eb, binding, state.havings as WhereNode[], buildSub)
    );
  }
  return out;
}

/** Compile a select for `state` (no execution — caller executes + hydrates). */
export function compileSelect(
  db: AnyDb,
  binding: ResolvedBinding,
  state: QueryState
): AnyQb {
  const buildSub = (sub: SubSelect): AnyQb => buildSubSelect(db, sub);
  let qb: AnyQb = withCtes(db, state).selectFrom(binding.table);
  for (const join of state.joins ?? []) {
    const left = join.leftRaw ? join.left : columnOf(binding, join.left, false);
    qb = qb[join.kind === "left" ? "leftJoin" : "innerJoin"](
      join.table,
      (on: AnyQb) => on.onRef(left, "=", join.right)
    );
  }
  qb = applyScopes(qb, binding, state);
  qb = applyNodes(qb, binding, state.wheres, buildSub);
  qb = applySearch(qb, binding, state);
  qb = applySelections(qb, binding, state);
  qb = applyGrouping(qb, binding, state, buildSub);
  // Compound selects wrap the whole query: unions come before order/limit.
  for (const union of state.unions ?? []) {
    const sub = buildSubSelect(db, union.sub);
    qb = union.all ? qb.unionAll(sub) : qb.union(sub);
  }
  for (const o of state.orderBys) {
    qb = qb.orderBy(o.raw ? o.field : columnOf(binding, o.field, false), o.dir);
  }
  qb = applyVectorOrder(qb, binding, state);
  if (state.limitValue !== undefined) qb = qb.limit(state.limitValue);
  if (state.offsetValue !== undefined) qb = qb.offset(state.offsetValue);
  if (state.lockMode === "update") qb = qb.forUpdate();
  else if (state.lockMode === "share") qb = qb.forShare();
  return qb;
}

/** Compile a mass update/delete base (wheres + scopes, no select). */
export function compileWriteBase(
  db: AnyDb,
  binding: ResolvedBinding,
  state: QueryState,
  verb: "update" | "delete"
): AnyQb {
  const base =
    verb === "update"
      ? db.updateTable(binding.table)
      : db.deleteFrom(binding.table);
  const scoped = applyScopes(base, binding, state);
  return applyNodes(scoped, binding, state.wheres, (sub) =>
    buildSubSelect(db, sub)
  );
}
