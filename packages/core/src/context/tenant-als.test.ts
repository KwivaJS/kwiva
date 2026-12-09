// Ambient tenant scope — key/path-safe tokenization (ADR-0019 D5).

import { describe, expect, test } from "bun:test";

import { tenantKeyToken, tenantPrefix } from "./tenant-als";

describe("tenant key token", () => {
  test("escapes separators, whitespace, slashes and backslashes", () => {
    expect(tenantKeyToken("acme:eu/north\\west team")).toBe(
      "acme%3Aeu%2Fnorth%5Cwest%20team"
    );
  });

  test("is injective across ids that used to collide", () => {
    expect(tenantKeyToken("ac:me")).not.toBe(tenantKeyToken("ac.me"));
    expect(tenantKeyToken("a/b")).not.toBe(tenantKeyToken("a.b"));
  });

  test("tenantPrefix stays a single token", () => {
    expect(tenantPrefix()).toBe("");
  });
});
