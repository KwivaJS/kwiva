// Full-text search injection for the Postgres grammar (ADR-0020 D3): a bound
// `websearch_to_tsquery` match, optional rank/headline projections, and
// rank-desc ordering unless the caller supplied an explicit `.orderBy()`.
// Split from `pg.ts` to stay within the file budget.

import { sql } from "../../dialect/kysely";
import type { QueryState, ResolvedBinding, SearchState } from "../compiler";
import { columnName } from "../naming";

/* eslint-disable @typescript-eslint/no-explicit-any */
type AnyQb = any;

/** Generated tsvector column name shared with the migration DSL. */
const SEARCH_VECTOR_COLUMN = "search_vector";

/** Bound FTS expressions shared by `.search()` and hybrid RRF ordering. */
export interface SearchExpression {
  vector: AnyQb;
  tsquery: AnyQb;
  /** `language::regconfig` literal (headline). */
  language: AnyQb;
}

/** `ts_rank`/`@@` operands for an active search, or undefined when undeclared. */
export function searchExpression(
  binding: ResolvedBinding,
  search: SearchState
): SearchExpression | undefined {
  const declared = binding.bound?.ir.options.search;
  if (declared === undefined) return undefined;
  const language = search.language ?? declared.language ?? "english";
  return {
    vector: sql.ref(SEARCH_VECTOR_COLUMN),
    tsquery: sql`websearch_to_tsquery(${language}::regconfig, ${search.term})`,
    language: sql`${language}::regconfig`,
  };
}

export function applySearch(
  qb: AnyQb,
  binding: ResolvedBinding,
  state: QueryState
): AnyQb {
  const search = state.search;
  if (search === undefined) return qb;
  const declared = binding.bound?.ir.options.search;
  if (declared === undefined) return qb; // builder already rejects this
  const fts = searchExpression(binding, search);
  if (fts === undefined) return qb;
  const { vector, tsquery, language } = fts;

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
        sql`ts_headline(${language}, ${sql.ref(columnName(first.field))}, ${tsquery})`.as(
          "headline"
        )
      );
    }
  }
  // Hybrid search owns ordering when `.nearest()` is active (ADR-0144).
  if (state.orderBys.length === 0 && state.nearest === undefined) {
    out = out.orderBy(sql`ts_rank(${vector}, ${tsquery})`, "desc");
  }
  return out;
}
