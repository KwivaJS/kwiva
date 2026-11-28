import { describe, expect, test } from "bun:test";

import { KwivaError } from "@kwiva/core";
import {
  defineModel,
  registerModel,
  searchAcross as dataSearchAcross,
  validateSearchConfig as dataValidate,
  type Model,
} from "@kwiva/data";

import { searchAcross, validateSearchConfig } from "./index";

describe("@kwiva/search re-export shim", () => {
  test("re-exports the identical data implementations", () => {
    expect(searchAcross).toBe(dataSearchAcross);
    expect(validateSearchConfig).toBe(dataValidate);
  });

  test("validation keeps its behavior and error type", () => {
    expect(
      validateSearchConfig({ engine: "postgres", language: "english" })
    ).toEqual({ engine: "postgres", language: "english" });
    expect(() => validateSearchConfig({ engine: "typesense" })).toThrow(
      KwivaError
    );
  });

  test("federated search keeps its merge behavior", async () => {
    const model = defineModel((f) => ({ id: f.id(), title: f.string() }), {});
    registerModel("ShimPost", model as object);
    (model as unknown as { search: unknown }).search = () => ({
      limit: (n: number) => ({
        get: async () =>
          [
            { title: "shim", searchRank: 0.7 },
            { title: "other", searchRank: 0.1 },
          ].slice(0, n),
      }),
    });
    const hits = await searchAcross([model as unknown as Model], "kwiva", 2);
    expect(hits.map((h) => h.model)).toEqual(["ShimPost", "ShimPost"]);
    expect(hits.map((h) => h.rank)).toEqual([0.7, 0.1]);
  });
});
