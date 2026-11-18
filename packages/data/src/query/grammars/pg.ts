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
import { columnName } from "../naming";

type AnyQb = any;

type AnyDb = Kysely<Record<string, Record<string, unknown>>>;

/** Generated tsvector column name shared with the migration DSL. */
const SEARCH_VECTOR_COLUMN = "search_vector";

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
  let connector: "and" | "or" = "and";
  for (const node of nodes) {
    let next: AnyQb;
    let nextConnector: "and" | "or" = "and";
    if (node.kind === "bool") {
      nextConnector = node.connector;
      next = toExpr(eb, binding, node.node, buildSub);
    } else {
      next = toExpr(eb, binding, node, buildSub);
    }
    if (acc === undefined) {
      acc = next;
      connector = nextConnector;
    } else if (nextConnector === "or" || connector === "or") {
      acc = eb.or([acc, next]);
      connector = "or";
    } else {
      acc = eb.and([acc, next]);
    }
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
  }
}

/** Synthetic binding for explicit-table sub-reads (refs are raw columns). */
function subBinding(table: string): ResolvedBinding {
  return {
    table,
    columns: new Map(),
    fields: new Map(),
    kinds: new Map(),
    softDeleteColumn: undefined,
    tenantColumn: undefined,
    pkColumn: "id",
  };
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

function foldGroup(
  eb: AnyQb,
  items: Array<{ connector: "and" | "or"; expr: AnyQb }>
): AnyQb {
  let acc = items[0]?.expr;
  let connector = items[0]?.connector ?? "and";
  for (const item of items.slice(1)) {
    if (item.connector === "or" || connector === "or") {
      acc = eb.or([acc, item.expr]);
      connector = "or";
    } else {
      acc = eb.and([acc, item.expr]);
    }
  }
  return acc;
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

/**
 * Inject full-text search (ADR-0020 D3): a bound `websearch_to_tsquery` match,
 * optional rank/headline projections, and rank-desc ordering unless the caller
 * supplied an explicit `.orderBy()`.
 */
function applySearch(
  qb: AnyQb,
  binding: ResolvedBinding,
  state: QueryState
): AnyQb {
  const search = state.search;
  if (search === undefined) return qb;
  const declared = binding.bound?.ir.options.search;
  if (declared === undefined) return qb; // builder already rejects this
  const language = search.language ?? declared.language ?? "english";
  const lang = sql`${language}::regconfig`;
  const tsquery = sql`websearch_to_tsquery(${lang}, ${search.term})`;
  const vector = sql.ref(SEARCH_VECTOR_COLUMN);

  let out: AnyQb = qb.where(sql`${vector} @@ ${tsquery}`);
  // Aggregates (count/max/...) call compileSelect with an empty `selects` list;
  // adding a rank projection/order there would break GROUP BY semantics.
  const isAggregate = state.selects !== undefined && state.selects.length === 0;
  if (isAggregate) return out;
  if (search.includeRank === true) {
    out = out.select(sql`ts_rank(${vector}, ${tsquery})`.as("searchRank"));
  }
  if (search.includeSnippet === true) {
    const first = declared.fields[0];
    if (first !== undefined) {
      out = out.select(
        sql`ts_headline(${lang}, ${sql.ref(columnName(first.field))}, ${tsquery})`.as(
          "headline"
        )
      );
    }
  }
  if (state.orderBys.length === 0) {
    out = out.orderBy(sql`ts_rank(${vector}, ${tsquery})`, "desc");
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
  let qb: AnyQb = db.selectFrom(binding.table);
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
  if (state.selects !== undefined) {
    const cols = state.selects.map((s) =>
      s.raw ? s.field : columnOf(binding, s.field, false)
    );
    qb = qb.select(cols);
    if (state.distinctFlag === true) qb = qb.distinct();
  } else if (state.distinctFlag === true) {
    qb = qb.selectAll().distinct();
  } else {
    qb = qb.selectAll();
  }
  for (const count of state.withCounts ?? []) {
    qb = qb.select((eb: AnyQb) =>
      buildAggregate(eb, count.agg).as(count.column)
    );
  }
  for (const o of state.orderBys) {
    qb = qb.orderBy(o.raw ? o.field : columnOf(binding, o.field, false), o.dir);
  }
  if (state.limitValue !== undefined) qb = qb.limit(state.limitValue);
  if (state.offsetValue !== undefined) qb = qb.offset(state.offsetValue);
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
