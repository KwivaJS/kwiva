import { describe, expect, test } from "bun:test";

import { validateLocaleConfig } from "./locale-config";

describe("validateLocaleConfig", () => {
  test("normalizes a full section", () => {
    expect(
      validateLocaleConfig({
        default: "en",
        supported: ["en", "pt_br", "en"],
        fallback: "en",
        catalogs: "src/lang",
        resolve: ["header", "cookie", "query", "header"],
        cookie: "lang",
        query: "lang",
      })
    ).toEqual({
      default: "en",
      supported: ["en", "pt-BR"],
      fallback: "en",
      catalogs: "src/lang",
      resolve: ["header", "cookie", "query"],
      cookie: "lang",
      query: "lang",
    });
  });

  test("requires default", () => {
    expect(() => validateLocaleConfig({})).toThrow(/locale\.default/);
    expect(() => validateLocaleConfig({ default: "" })).toThrow(
      /locale\.default/
    );
    expect(() => validateLocaleConfig({ default: 1 })).toThrow(
      /locale\.default/
    );
  });

  test("rejects a non-object", () => {
    expect(() => validateLocaleConfig(null)).toThrow(/object/);
    expect(() => validateLocaleConfig([])).toThrow(/object/);
    expect(() => validateLocaleConfig("en")).toThrow(/object/);
  });

  test("rejects malformed fields with their path", () => {
    expect(() =>
      validateLocaleConfig({ default: "en", supported: "en" })
    ).toThrow(/locale\.supported/);
    expect(() =>
      validateLocaleConfig({ default: "en", supported: [1] })
    ).toThrow(/locale\.supported\[0\]/);
    expect(() => validateLocaleConfig({ default: "en", fallback: "" })).toThrow(
      /locale\.fallback/
    );
    expect(() =>
      validateLocaleConfig({ default: "en", resolve: ["session"] })
    ).toThrow(/locale\.resolve\[0\]/);
    expect(() => validateLocaleConfig({ default: "en", cookie: 3 })).toThrow(
      /locale\.cookie/
    );
    expect(() => validateLocaleConfig({ default: "en", query: "" })).toThrow(
      /locale\.query/
    );
    expect(() => validateLocaleConfig({ default: "en", catalogs: 2 })).toThrow(
      /locale\.catalogs/
    );
  });

  test("rejects an invalid locale tag", () => {
    expect(() => validateLocaleConfig({ default: "not a locale" })).toThrow(
      /locale\.default/
    );
  });
});
