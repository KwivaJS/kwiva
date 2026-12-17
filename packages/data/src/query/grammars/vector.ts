// pgvector SQL for the Postgres grammar (ADR-0144).
//
// Distance operators: `<=>` cosine, `<->` L2, `<#>` negative inner product
// (Postgres orders `<#>` ascending for "most similar"). Embeddings bind as
// text (`'[1,2,3]'::vector`) so no pgvector client/type is needed.
//
// Hybrid `.search(term).nearest(...)` keeps the FTS predicate as the
// candidate filter and fuses the two rankings with reciprocal-rank fusion:
//   rrf(d) = 1 / (k + rank_fts(d)) + 1 / (k + rank_vec(d)),  k = 60
// where rank_fts orders the candidates by `ts_rank` desc and rank_vec by
// vector distance asc. Higher rrf wins.

import { sql } from "../../dialect/kysely";
import type {
  NearestState,
  QueryState,
  ResolvedBinding,
  VectorMetric,
} from "../compiler";
import { searchExpression } from "./search";

/* eslint-disable @typescript-eslint/no-explicit-any */
type AnyQb = any;

/** Distance operator per metric (`<#>` is the negative inner product). */
export const VECTOR_OPERATOR: Record<VectorMetric, string> = {
  cosine: "<=>",
  l2: "<->",
  ip: "<#>",
};

/** Reciprocal-rank-fusion constant (Cormack et al. use k = 60). */
export const RRF_K = 60;

/** Aggregates compile with an empty select list; ranks would break GROUP BY. */
function isAggregate(state: QueryState): boolean {
  return state.selects !== undefined && state.selects.length === 0;
}

function columnOf(binding: ResolvedBinding, field: string): string {
  const column = binding.columns.get(field);
  if (column === undefined) throw new Error(`unknown field "${field}"`);
  return column;
}

/** Bound vector literal: `'[1,2,3]'::vector` (never a JS array parameter). */
export function vectorLiteral(embedding: number[]): AnyQb {
  return sql`${JSON.stringify(embedding)}::vector`;
}

/** Distance expression `column <op> $embedding`. */
export function distanceExpression(
  binding: ResolvedBinding,
  field: string,
  embedding: number[],
  metric: VectorMetric
): AnyQb {
  const column = sql.ref(columnOf(binding, field));
  const operator = sql.raw(VECTOR_OPERATOR[metric]);
  return sql`${column} ${operator} ${vectorLiteral(embedding)}`;
}

/** Add `.selectDistance(...)` projections to the select list. */
export function applyDistanceSelects(
  qb: AnyQb,
  binding: ResolvedBinding,
  state: QueryState
): AnyQb {
  if (isAggregate(state)) return qb;
  let out = qb;
  for (const item of state.distanceSelects ?? []) {
    const distance = distanceExpression(
      binding,
      item.field,
      item.embedding,
      item.metric
    );
    out = out.select(sql`${distance}`.as(item.as));
  }
  return out;
}

/** RRF ordering expression, or undefined without an active FTS clause. */
function hybridScore(
  binding: ResolvedBinding,
  state: QueryState,
  nearest: NearestState
): AnyQb | undefined {
  const search = state.search;
  if (search === undefined) return undefined;
  const fts = searchExpression(binding, search);
  if (fts === undefined) return undefined;
  const distance = distanceExpression(
    binding,
    nearest.field,
    nearest.embedding,
    nearest.metric
  );
  const textRank = sql`rank() over (order by ts_rank(${fts.vector}, ${fts.tsquery}) desc)`;
  const vectorRank = sql`rank() over (order by ${distance} asc)`;
  const k = sql.raw(String(RRF_K));
  return sql`(1.0 / (${k} + ${textRank}) + 1.0 / (${k} + ${vectorRank}))`;
}

/**
 * Default ordering for `.nearest(...)`: plain distance, or hybrid RRF when
 * `.search()` is also active. Explicit `.orderBy()` and aggregates win.
 */
export function applyVectorOrder(
  qb: AnyQb,
  binding: ResolvedBinding,
  state: QueryState
): AnyQb {
  const nearest = state.nearest;
  if (nearest === undefined) return qb;
  if (isAggregate(state) || state.orderBys.length > 0) return qb;
  const hybrid = hybridScore(binding, state, nearest);
  if (hybrid !== undefined) return qb.orderBy(hybrid, "desc");
  const distance = distanceExpression(
    binding,
    nearest.field,
    nearest.embedding,
    nearest.metric
  );
  return qb.orderBy(distance, "asc");
}
