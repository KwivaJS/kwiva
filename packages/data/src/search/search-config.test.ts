import { describe, expect, test } from "bun:test";

import { KwivaError } from "@kwivajs/core";

import { validateSearchConfig } from "./search-config";

describe("validateSearchConfig (data domain)", () => {
  test("accepts postgres with a language", () => {
    expect(
      validateSearchConfig({ engine: "postgres", language: "english" })
    ).toEqual({ engine: "postgres", language: "english" });
  });

  test("defaults language when omitted", () => {
    expect(validateSearchConfig({ engine: "postgres" })).toEqual({
      engine: "postgres",
    });
  });

  test("rejects non-object and unsupported engine values", () => {
    expect(() => validateSearchConfig(null)).toThrow(KwivaError);
    expect(() => validateSearchConfig("postgres")).toThrow(
      "search config must be an object"
    );
    expect(() => validateSearchConfig({ engine: "typesense" })).toThrow(
      'search.engine must be "postgres"'
    );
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
