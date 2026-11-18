// Ambient tenant scope — key/path-safe tokenization (ADR-0019 D5).

import { describe, expect, test } from "bun:test";

import { tenantKeyToken, tenantPrefix } from "./tenant-als";

describe("tenant key token", () => {
  test("escapes separators, whitespace, slashes and backslashes", () => {
    expect(tenantKeyToken("acme:eu/north\\west team")).toBe(
      "acme.eu.north.west.team"
    );
  });

  test("tenantPrefix stays a single token", () => {
    expect(tenantPrefix()).toBe("");
  });
});
