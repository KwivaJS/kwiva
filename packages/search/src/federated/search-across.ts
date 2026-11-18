// Federated search across opted-in models (ADR-0020 D4). Uses only the
// public `@kwiva/data` surface — no Kysely import, no raw SQL.

import { boundOf, type Model } from "@kwiva/data";

/** One result from a federated search, tagged with its source model. */
export interface SearchHit {
  /** Registered model name (e.g. "Post"). */
  model: string;
  /** Hydrated model instance/row. */
  row: Record<string, unknown>;
  /** Normalized `ts_rank` used for cross-model ordering. */
  rank: number;
}

function toRank(value: unknown): number {
  const rank = Number(value);
  return Number.isFinite(rank) ? rank : 0;
}

/**
 * Search each model (its own `search` declaration + scopes still apply), merge
 * the hits by `searchRank`, and return the top `limit` across all models.
 */
export async function searchAcross(
  models: Array<Model>,
  term: string,
  limit = 20
): Promise<SearchHit[]> {
  const hits: SearchHit[] = [];
  const take = Math.max(0, limit);
  for (const model of models) {
    const name = boundOf(model as object)?.name ?? "unknown";
    const rows = (await model
      .search(term, { includeRank: true })
      .limit(take)
      .get()) as unknown as Array<Record<string, unknown>>;
    for (const row of rows) {
      hits.push({ model: name, row, rank: toRank(row["searchRank"]) });
    }
  }
  hits.sort((a, b) => b.rank - a.rank);
  return hits.slice(0, take);
}
