// tryParseWithSchemaSync — value / invalid / async discrimination.

import { describe, expect, test } from "bun:test";

import { tryParseWithSchemaSync, type StandardSchema } from "./standard-schema";

function schema(
  validate: (value: unknown) => unknown
): StandardSchema<unknown> {
  return {
    "~standard": { version: 1, vendor: "test", validate },
  } as StandardSchema<unknown>;
}

describe("tryParseWithSchemaSync", () => {
  test("returns the parsed value for synchronous success", () => {
    const result = tryParseWithSchemaSync(
      schema((value) => ({
        value: { q: String((value as { q: unknown }).q).toUpperCase() },
      })),
      { q: "x" }
    );
    expect(result).toEqual({ state: "value", value: { q: "X" } });
  });

  test("returns issues for synchronous failure", () => {
    const result = tryParseWithSchemaSync(
      schema(() => ({ issues: [{ message: "bad q" }] })),
      { q: "x" }
    );
    expect(result.state).toBe("invalid");
    if (result.state === "invalid") {
      expect(result.issues[0]?.message).toBe("bad q");
    }
  });

  test("reports async when validate returns a promise", () => {
    const result = tryParseWithSchemaSync(
      schema(async (value) => ({ value })),
      { q: "x" }
    );
    expect(result).toEqual({ state: "async" });
  });
});
