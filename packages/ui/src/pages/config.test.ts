import { describe, expect, test } from "bun:test";

import { validatePagesConfig } from "./config";

describe("validatePagesConfig", () => {
  test("accepts a middleware factory", () => {
    const middleware = (pattern: string): object[] | undefined =>
      pattern === "/" ? [] : undefined;
    expect(validatePagesConfig({ middleware }).middleware).toBe(middleware);
  });

  test("defaults to an empty section", () => {
    expect(validatePagesConfig({})).toEqual({});
  });

  test("rejects non-objects and non-function middleware", () => {
    expect(() => validatePagesConfig(null)).toThrow(/object/);
    expect(() => validatePagesConfig([])).toThrow(/object/);
    expect(() => validatePagesConfig({ middleware: ["x"] })).toThrow(
      /function/
    );
  });
});
