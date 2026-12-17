// Full-text search clause — `.search(term, opts?)` (ADR-0020 D3).
//
// Sets the search slot on `QueryState`; the FTS SQL (bound parameters, rank,
// headline) is injected by `grammars/pg.ts`. Declaration is validated here so
// a model without `options.search` fails fast with a developer-facing error.

import { KwivaError } from "@kwivajs/core";

import { QueryBuilder } from "../builder";
import { modelOf, stateOf } from "../state";

/** Options accepted by `.search(term, opts?)` / `Model.search(term, opts?)`. */
export interface SearchOptions {
  /** Override the model's declared regconfig for this query. */
  language?: string;
  /** Select `ts_rank(...)` as `searchRank`. */
  includeRank?: boolean;
  /** Select `ts_headline(...)` as `headline`. */
  includeSnippet?: boolean;
  /** `"rank"` (default) or a field name; fluent `.orderBy()` always wins. */
  orderBy?: string;
}

export interface SearchMethods {
  search(term: string, opts?: SearchOptions): this;
}

// `ErrorCode` is owned by @kwivajs/core (ADR-0022 added SEARCH_NOT_CONFIGURED).

/* eslint-disable @typescript-eslint/no-explicit-any */
export const searchMethods: SearchMethods = {
  search(this: QueryBuilder<any>, term: string, opts: SearchOptions = {}): any {
    const bound = modelOf(this);
    if (bound.ir.options.search === undefined) {
      throw new KwivaError(
        "SEARCH_NOT_CONFIGURED",
        `model "${bound.name ?? "(unnamed)"}" declares no search fields — add a ` +
          `"search: { fields: [...] }" block to defineModel(...) and a ` +
          `db.searchable(...) migration before calling .search()`
      );
    }
    const out = this.next();
    stateOf(out).search = {
      term,
      ...(opts.language !== undefined ? { language: opts.language } : {}),
      ...(opts.includeRank !== undefined
        ? { includeRank: opts.includeRank }
        : {}),
      ...(opts.includeSnippet !== undefined
        ? { includeSnippet: opts.includeSnippet }
        : {}),
    };
    if (opts.orderBy !== undefined && opts.orderBy !== "rank") {
      out.orderBy(opts.orderBy);
    }
    return out;
  },
};
