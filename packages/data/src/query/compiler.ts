// Fluent → Kysely compiler (kysely-pglite-bunsql.md D6/D7).
//
// Field refs are translated camelCase → snake_case BEFORE reaching Kysely;
// raw column strings pass through. Tenant + soft-delete scopes inject here.
// Kysely *types* only in this file (runtime stays in `dialect/`).
//
// `AnyQb` is the single dynamic-SQL boundary: table/column names are runtime
// strings Kysely's static generics cannot see. All dynamic query construction
// funnels through it; public types never leak it (coding-standard rule 3).

/* eslint-disable @typescript-eslint/no-explicit-any */
import type { Kysely } from "kysely";

import { mapDbError } from "../dialect/kysely";
import type { BoundModel } from "../model/define-model";
import { tableColumns } from "./naming";

type AnyQb = any;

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
    };

export interface OrderSpec {
  field: string;
  dir: "asc" | "desc";
  raw: boolean;
}

export interface SelectSpec {
  field: string;
  raw: boolean;
}

export interface SubSelect {
  table: string;
  selects: SelectSpec[];
  wheres: WhereNode[];
  orderBys: OrderSpec[];
  limitValue?: number;
}

export interface JoinSpec {
  table: string;
  kind: "inner" | "left";
  left: string;
  leftRaw: boolean;
  right: string;
}

export interface QueryState {
  wheres: WhereNode[];
  orderBys: OrderSpec[];
  limitValue?: number;
  offsetValue?: number;
  selects?: SelectSpec[];
  distinctFlag?: boolean;
  withs: string[];
  joins: JoinSpec[];
  withTrashedFlag?: boolean;
  onlyTrashedFlag?: boolean;
  tenantId?: string;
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
  kinds: Map<string, import("@kwiva/core").FieldKind>;
  softDeleteColumn: string | undefined;
  tenantColumn: string | undefined;
  pkColumn: string;
}

/** Resolve a bound model to table + column maps (throws when unregistered). */
export function resolveBinding(bound: BoundModel): ResolvedBinding {
  if (bound.table === undefined || bound.name === undefined) {
    throw new Error(
      "model is not registered — call registerModel(name, model) or boot the app before querying"
    );
  }
  const maps = tableColumns(bound.ir);
  const pkField = Object.values(bound.ir.fields).find((f) => f.primaryKey);
  const pkKey = pkField?.name ?? bound.ir.options.primaryKey ?? "id";
  const kinds = new Map<string, import("@kwiva/core").FieldKind>();
  for (const field of Object.values(bound.ir.fields))
    kinds.set(field.column, field.kind);
  return {
    table: bound.table,
    columns: maps.byField,
    fields: maps.byColumn,
    kinds,
    softDeleteColumn: bound.ir.options.softDelete ? "deleted_at" : undefined,
    tenantColumn:
      bound.ir.options.tenantField !== undefined
        ? maps.byField.get(bound.ir.options.tenantField)
        : undefined,
    pkColumn: maps.byField.get(pkKey) ?? pkKey,
  };
}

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

type AnyDb = Kysely<Record<string, Record<string, unknown>>>;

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
  }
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
  // Synthetic binding: sub-select refs are raw columns on an explicit table.
  const binding: ResolvedBinding = {
    table: sub.table,
    columns: new Map(),
    fields: new Map(),
    kinds: new Map(),
    softDeleteColumn: undefined,
    tenantColumn: undefined,
    pkColumn: "id",
  };
  const nested = (inner: SubSelect): AnyQb => buildSubSelect(db, inner);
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

/** Execute with Kwiva error mapping (all terminals funnel through here). */
export async function executeMapped<T>(run: () => Promise<T>): Promise<T> {
  queryListener?.();
  try {
    return await run();
  } catch (error) {
    throw mapDbError(error);
  }
}

/**
 * Query observation hook (tests assert N+1 behavior through it; future
 * home of per-query metrics). One invocation per executed query.
 */
let queryListener: (() => void) | undefined;

/** Set (or clear) the query listener. Test-only. */
export function setQueryListener(listener: (() => void) | undefined): void {
  queryListener = listener;
}

import { hydrateRow } from "./hydrate";

/**
 * Run a select: compile → execute → hydrate to plain field-keyed data
 * (no instances, no eager loads). Instances + eager attach happen in the
 * builder and the relations loader.
 */
export async function runSelect(
  db: AnyDb,
  binding: ResolvedBinding,
  state: QueryState
): Promise<Array<Record<string, unknown>>> {
  return executeMapped(async () => {
    const rows = (await compileSelect(db, binding, state).execute()) as Array<
      Record<string, unknown>
    >;
    return rows.map((row) => hydrateRow(binding, binding.kinds, row));
  });
}
