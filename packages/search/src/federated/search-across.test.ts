import { describe, expect, test } from "bun:test";

import { defineModel, registerModel, type Model } from "@kwiva/data";

import { searchAcross } from "./search-across";

/** Real registered models with a stubbed `.search()` — no database needed. */
function stubModel(name: string, rows: Array<Record<string, unknown>>): Model {
  const model = defineModel((f) => ({ id: f.id(), title: f.string() }), {});
  registerModel(name, model as object);
  (model as unknown as { search: unknown }).search = () => ({
    limit: (n: number) => ({
      get: async () => rows.slice(0, n),
    }),
  });
  return model as unknown as Model;
}

describe("searchAcross", () => {
  test("merges model results by rank and applies limit", async () => {
    const posts = stubModel("SearchPost", [
      { title: "top post", searchRank: 0.9 },
      { title: "low post", searchRank: 0.2 },
    ]);
    const notes = stubModel("SearchNote", [
      { title: "mid note", searchRank: 0.6 },
    ]);
    const hits = await searchAcross([posts, notes], "kwiva", 3);
    expect(hits.map((h) => h.model)).toEqual([
      "SearchPost",
      "SearchNote",
      "SearchPost",
    ]);
    expect(hits.map((h) => h.rank)).toEqual([0.9, 0.6, 0.2]);
  });

  test("normalizes a missing rank to zero", async () => {
    const posts = stubModel("RanklessPost", [{ title: "no rank" }]);
    const hits = await searchAcross([posts], "kwiva", 1);
    expect(hits[0]?.rank).toBe(0);
  });
});
