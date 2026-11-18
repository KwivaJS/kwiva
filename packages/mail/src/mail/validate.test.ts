import { describe, expect, test } from "bun:test";

import { validateMailConfig } from "./validate";

describe("validateMailConfig", () => {
  test("returns a normalized section", () => {
    expect(
      validateMailConfig({ transport: "console", from: "a@b.co" })
    ).toEqual({
      transport: "console",
      from: "a@b.co",
    });
    expect(validateMailConfig({})).toEqual({});
  });

  test("rejects a non-object section", () => {
    expect(() => validateMailConfig("console")).toThrow(/must be an object/);
    expect(() => validateMailConfig(null)).toThrow(/must be an object/);
  });

  test("rejects an unknown transport", () => {
    expect(() => validateMailConfig({ transport: "pigeon" })).toThrow(
      /mail.transport must be one of/
    );
  });

  test("rejects an empty sender", () => {
    expect(() => validateMailConfig({ from: "" })).toThrow(
      /mail.from must be a non-empty string/
    );
  });
});
