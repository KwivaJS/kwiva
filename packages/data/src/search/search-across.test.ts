import { describe, expect, test } from "bun:test";

import { KwivaError } from "@kwivajs/core";

import { defineModel, type Model } from "../model/define-model";
import { bindModelName } from "../model/register";
import type { SearchOptions } from "../query/clauses/search";
import { searchAcross } from "./search-across";

interface SearchCall {
  term: string;
  options: SearchOptions;
  limit: number;
}

/** Real registered models with a stubbed `.search()` — no database needed. */
function stubModel(
  name: string,
  rows: Array<Record<string, unknown>>,
  calls?: SearchCall[]
): Model {
  const model = defineModel((f) => ({ id: f.id(), title: f.string() }), {});
  bindModelName(name, model as object);
  (model as unknown as { search: unknown }).search = (
    term: string,
    options: SearchOptions
  ) => ({
    limit: (n: number) => {
      calls?.push({ term, options, limit: n });
      return { get: async () => rows.slice(0, n) };
    },
  });
  return model as unknown as Model;
}

describe("searchAcross (data domain)", () => {
  test("merges model results by rank and applies the limit", async () => {
    const posts = stubModel("DataPost", [
      { title: "top post", searchRank: 0.9 },
      { title: "low post", searchRank: 0.2 },
    ]);
    const notes = stubModel("DataNote", [
      { title: "mid note", searchRank: 0.6 },
    ]);
    const hits = await searchAcross([posts, notes], "kwiva", 3);
    expect(hits.map((h) => h.model)).toEqual([
      "DataPost",
      "DataNote",
      "DataPost",
    ]);
    expect(hits.map((h) => h.rank)).toEqual([0.9, 0.6, 0.2]);
  });

  test("normalizes a missing rank to zero", async () => {
    const posts = stubModel("RanklessDataPost", [{ title: "no rank" }]);
    expect((await searchAcross([posts], "kwiva", 1))[0]?.rank).toBe(0);
  });

  test("rejects an unregistered model instead of naming it unknown", async () => {
    const anonymous = defineModel((f) => ({ id: f.id() }), {});
    await expect(
      searchAcross([anonymous as unknown as Model], "kwiva", 1)
    ).rejects.toThrow(KwivaError);
  });

  test("applies a per-model weight without changing the reported rank", async () => {
    const posts = stubModel("WeightedDataPost", [
      { title: "boosted", searchRank: 0.2 },
    ]);
    const notes = stubModel("WeightedDataNote", [
      { title: "plain", searchRank: 0.5 },
    ]);
    const hits = await searchAcross([posts, notes], "kwiva", 2, {
      models: { WeightedDataPost: { weight: 3 } },
    });
    expect(hits.map((h) => h.model)).toEqual([
      "WeightedDataPost",
      "WeightedDataNote",
    ]);
    expect(hits[0]?.rank).toBe(0.2);
    expect(hits[0]?.score).toBeCloseTo(0.6);
    expect(hits[1]?.score).toBeUndefined();
  });

  test("cursor skips merged hits with a stable tie order", async () => {
    const posts = stubModel("CursorDataPost", [
      { title: "first", searchRank: 0.5 },
      { title: "second", searchRank: 0.5 },
    ]);
    const notes = stubModel("CursorDataNote", [
      { title: "third", searchRank: 0.5 },
    ]);
    const hits = await searchAcross([posts, notes], "kwiva", 1, {
      cursor: 1,
    });
    expect(hits[0]?.row["title"]).toBe("second");
  });

  test("forwards per-model options and fetches cursor + limit rows", async () => {
    const calls: SearchCall[] = [];
    const posts = stubModel(
      "OptionDataPost",
      [
        { title: "first", searchRank: 0.4 },
        { title: "second", searchRank: 0.3 },
        {
          title: "snippet",
          searchRank: 0.2,
          headline: "<b>snippet</b>",
        },
      ],
      calls
    );
    const hits = await searchAcross<{ headline?: string; title: string }>(
      [posts],
      "kwiva",
      1,
      {
        cursor: 2,
        models: {
          optiondatapost: {
            language: "simple",
            includeSnippet: true,
            orderBy: "title",
          },
        },
      }
    );
    expect(calls[0]).toEqual({
      term: "kwiva",
      options: {
        language: "simple",
        includeRank: true,
        includeSnippet: true,
        orderBy: "title",
      },
      limit: 3,
    });
    expect(hits[0]?.headline).toBe("<b>snippet</b>");
    expect(hits[0]?.row.title).toBe("snippet");
  });

  test("normalizes limit and skips queries for a zero limit", async () => {
    const calls: SearchCall[] = [];
    const posts = stubModel("EmptyDataPost", [{ searchRank: 1 }], calls);
    expect(await searchAcross([posts], "kwiva", 0)).toEqual([]);
    expect(await searchAcross([posts], "kwiva", -3)).toEqual([]);
    expect(await searchAcross([posts], "kwiva", Number.NaN)).toEqual([]);
    expect(calls).toEqual([]);
    expect((await searchAcross([posts], "kwiva", 1.9)).length).toBe(1);
  });
});
