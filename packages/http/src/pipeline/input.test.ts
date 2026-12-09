import { describe, expect, test } from "bun:test";

import { parsePart, validateInput } from "./input";

const asyncSchema = {
  "~standard": {
    version: 1 as const,
    vendor: "test",
    async validate(value: unknown) {
      await Promise.resolve();
      if (typeof value !== "string") {
        return { issues: [{ message: "expected a string" }] };
      }
      return { value: value.toUpperCase() };
    },
  },
};

describe("Standard Schema validation", () => {
  test("parsePart awaits an async validator", async () => {
    await expect(parsePart("body", asyncSchema, "hello")).resolves.toBe(
      "HELLO"
    );
  });

  test("parsePart reports async validator issues", async () => {
    await expect(parsePart("body", asyncSchema, 42)).rejects.toThrow(
      "Invalid body"
    );
  });

  test("validateInput awaits every declared section", async () => {
    const input = await validateInput(
      { body: "hello" },
      {} as never,
      undefined,
      { body: asyncSchema }
    );
    expect(input.body).toBe("HELLO");
  });
});
