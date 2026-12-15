import { describe, expect, test } from "bun:test";

import { envelopeTenant, tenantInput, tenantOf } from "./tenant";

describe("tenant helpers", () => {
  test("reads a non-empty tenant id from input", () => {
    expect(tenantOf({ tenantId: "acme" })).toBe("acme");
    expect(tenantOf({ tenantId: "" })).toBeUndefined();
    expect(tenantOf({ tenantId: 42 })).toBeUndefined();
    expect(tenantOf(null)).toBeUndefined();
  });

  test("reads the tenant from an envelope's metadata", () => {
    expect(envelopeTenant({ metadata: { tenantId: "acme" } })).toBe("acme");
    expect(envelopeTenant({ metadata: {} })).toBeUndefined();
    expect(envelopeTenant(undefined)).toBeUndefined();
  });

  test("tenantInput prefers explicit input, then the envelope", () => {
    expect(tenantInput({ ticketId: "t1" }, { metadata: { tenantId: "a" } })).toEqual({
      ticketId: "t1",
      tenantId: "a",
    });
    expect(
      tenantInput({ tenantId: "explicit" }, { metadata: { tenantId: "other" } })
    ).toEqual({ tenantId: "explicit" });
    expect(tenantInput({ ticketId: "t1" })).toEqual({ ticketId: "t1" });
  });
});
