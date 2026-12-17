import { describe, expect, test } from "bun:test";

import { validateServerConfig } from "./options";

describe("validateServerConfig trustedProxies", () => {
  test("accepts a list of addresses and CIDRs", () => {
    const config = validateServerConfig({
      trustedProxies: ["127.0.0.1", "10.0.0.0/8", "::1"],
    });
    expect(config.trustedProxies).toEqual(["127.0.0.1", "10.0.0.0/8", "::1"]);
  });

  test("accepts an empty list", () => {
    expect(validateServerConfig({ trustedProxies: [] }).trustedProxies).toEqual(
      []
    );
  });

  test("rejects non-arrays and non-string entries", () => {
    expect(() => validateServerConfig({ trustedProxies: "127.0.0.1" })).toThrow(
      /trustedProxies/
    );
    expect(() => validateServerConfig({ trustedProxies: [1] })).toThrow(
      /trustedProxies/
    );
  });
});
