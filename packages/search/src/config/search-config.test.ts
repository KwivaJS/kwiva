import { describe, expect, test } from "bun:test";

import { KwivaError } from "@kwiva/core";

import { validateSearchConfig } from "./search-config";

describe("validateSearchConfig", () => {
  test("accepts the postgres engine with a language", () => {
    expect(
      validateSearchConfig({ engine: "postgres", language: "english" })
    ).toEqual({ engine: "postgres", language: "english" });
  });

  test("defaults language when omitted", () => {
    expect(validateSearchConfig({ engine: "postgres" })).toEqual({
      engine: "postgres",
    });
  });

  test("rejects a non-object value", () => {
    expect(() => validateSearchConfig(null)).toThrow(KwivaError);
    expect(() => validateSearchConfig("postgres")).toThrow(
      "search config must be an object"
    );
  });

  test("rejects an unsupported engine", () => {
    try {
      validateSearchConfig({ engine: "typesense" });
      throw new Error("expected a validation error");
    } catch (error) {
      expect((error as KwivaError).code).toBe("VALIDATION");
      expect((error as Error).message).toContain(
        'search.engine must be "postgres"'
      );
    }
  });

  test("rejects an unsafe language literal", () => {
    expect(() =>
      validateSearchConfig({ engine: "postgres", language: "en'gl;ish" })
    ).toThrow("plain Postgres regconfig identifier");
    expect(() =>
      validateSearchConfig({ engine: "postgres", language: 42 })
    ).toThrow("plain Postgres regconfig identifier");
  });
});
