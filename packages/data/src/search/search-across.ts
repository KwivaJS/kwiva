// Federated search across opted-in models (ADR-0020 D4). Uses only the
// public model/query surface of @kwiva/data — the SQL seam stays in query/.
// Implementation moved here from @kwiva/search; that package re-exports it.

import { KwivaError } from "@kwiva/core";

import { boundOf, type Model } from "../model/define-model";
import type { SearchOptions } from "../query/clauses/search";

/** One result from a federated search, tagged with its source model. */
export interface SearchHit<
  TRow extends Record<string, unknown> = Record<string, unknown>,
> {
  /** Registered model name (e.g. "Post"). */
  model: string;
  /** Hydrated model instance/row. */
  row: TRow;
  /** Normalized `ts_rank` used for cross-model ordering. */
  rank: number;
  /** Effective rank after a per-model weight; present only when non-default. */
  score?: number;
  /** `ts_headline` snippet when `includeSnippet` was requested. */
  headline?: string;
}

/** Per-model overrides for a single `searchAcross` call. */
export interface SearchModelOptions extends SearchOptions {
  /** Rank multiplier when merging hits across models (default 1). */
  weight?: number;
}

/** Additive options for `searchAcross` (existing positional calls are intact). */
export interface SearchAcrossOptions {
  /** Offset into the merged, ranked result set (default 0). */
  cursor?: number;
  /** Overrides keyed by registered model name (case-insensitive fallback). */
  models?: Record<string, SearchModelOptions>;
}

interface RankedHit<
  TRow extends Record<string, unknown> = Record<string, unknown>,
> {
  hit: SearchHit<TRow>;
  score: number;
  modelIndex: number;
  rowIndex: number;
}

function toRank(value: unknown): number {
  const rank = Number(value);
  return Number.isFinite(rank) ? rank : 0;
}

function toCount(value: number): number {
  return Number.isFinite(value) ? Math.max(0, Math.trunc(value)) : 0;
}

function toWeight(value: number | undefined): number {
  return value !== undefined && Number.isFinite(value) && value > 0 ? value : 1;
}

function searchOptionsFor(
  options: SearchModelOptions | undefined
): SearchOptions {
  return {
    ...(options?.language !== undefined ? { language: options.language } : {}),
    includeRank: true,
    ...(options?.includeSnippet !== undefined
      ? { includeSnippet: options.includeSnippet }
      : {}),
    ...(options?.orderBy !== undefined ? { orderBy: options.orderBy } : {}),
  };
}

/**
 * Search each model (its own `search` declaration + scopes still apply), merge
 * the hits by score, and return the top `limit` across all models. Ties keep
 * model/row order so `cursor` pagination is deterministic.
 */
export async function searchAcross<
  TRow extends Record<string, unknown> = Record<string, unknown>,
>(
  models: ReadonlyArray<Model>,
  term: string,
  limit = 20,
  options: SearchAcrossOptions = {}
): Promise<Array<SearchHit<TRow>>> {
  const take = toCount(limit);
  if (take === 0) return [];
  const cursor = toCount(options.cursor ?? 0);
  const window = Math.min(cursor + take, Number.MAX_SAFE_INTEGER);
  const hits: Array<RankedHit<TRow>> = [];

  for (let index = 0; index < models.length; index += 1) {
    const model = models[index]!;
    const name = boundOf(model as object)?.name;
    if (name === undefined) {
      throw new KwivaError(
        "VALIDATION",
        `searchAcross: model at index ${index} has no registered name — boot the app or pass \`name\` to defineModel before searching`
      );
    }
    const perModel =
      options.models?.[name] ?? options.models?.[name.toLowerCase()];
    const weight = toWeight(perModel?.weight);
    const rows = (await model
      .search(term, searchOptionsFor(perModel))
      .limit(window)
      .get()) as unknown as Array<Record<string, unknown>>;
    for (let rowIndex = 0; rowIndex < rows.length; rowIndex += 1) {
      const row = rows[rowIndex]!;
      const rank = toRank(row["searchRank"]);
      const score = rank * weight;
      hits.push({
        hit: {
          model: name,
          row: row as unknown as TRow,
          rank,
          ...(weight !== 1 ? { score } : {}),
          ...(typeof row["headline"] === "string"
            ? { headline: row["headline"] }
            : {}),
        },
        score,
        modelIndex: index,
        rowIndex,
      });
    }
  }

  hits.sort(
    (a, b) =>
      b.score - a.score ||
      a.modelIndex - b.modelIndex ||
      a.rowIndex - b.rowIndex
  );
  return hits.slice(cursor, cursor + take).map((entry) => entry.hit);
}
