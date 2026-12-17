import { describe, expect, test } from "bun:test";

import { ValidationError } from "@kwivajs/core";

import { DEFAULT_AUDIT_CONFIG, validateAuditConfig } from "./audit";

describe("audit config", () => {
  test("empty input yields the documented defaults", () => {
    expect(validateAuditConfig(undefined)).toEqual(DEFAULT_AUDIT_CONFIG);
    expect(validateAuditConfig({})).toEqual(DEFAULT_AUDIT_CONFIG);
  });

  test("partial input keeps unrelated defaults", () => {
    const config = validateAuditConfig({ retentionDays: 30, includeIp: true });
    expect(config.retentionDays).toBe(30);
    expect(config.includeIp).toBe(true);
    expect(config.store).toBe(DEFAULT_AUDIT_CONFIG.store);
    expect(config.redactKeys).toEqual(DEFAULT_AUDIT_CONFIG.redactKeys);
  });

  test("redact keys are de-duplicated and frozen", () => {
    const config = validateAuditConfig({
      redactKeys: ["password", "password", "token"],
    });
    expect(config.redactKeys).toEqual(["password", "token"]);
    expect(Object.isFrozen(config.redactKeys)).toBe(true);
    expect(Object.isFrozen(config)).toBe(true);
  });

  test("zero retention means keep forever (valid)", () => {
    expect(validateAuditConfig({ retentionDays: 0 }).retentionDays).toBe(0);
  });

  test("bad values fail fast with the section field", () => {
    expect(() => validateAuditConfig({ store: "s3" })).toThrow(ValidationError);
    expect(() => validateAuditConfig({ store: "s3" })).toThrow("audit.store");
    expect(() => validateAuditConfig({ retentionDays: -1 })).toThrow(
      "audit.retentionDays"
    );
    expect(() => validateAuditConfig({ retentionDays: 1.5 })).toThrow(
      "audit.retentionDays"
    );
    expect(() => validateAuditConfig({ enabled: "yes" })).toThrow(
      "audit.enabled"
    );
    expect(() => validateAuditConfig({ redactKeys: ["ok", ""] })).toThrow(
      "audit.redactKeys[]"
    );
    expect(() => validateAuditConfig({ includeUserAgent: 1 })).toThrow(
      "audit.includeUserAgent"
    );
  });

  test("an array is not a config section", () => {
    expect(() => validateAuditConfig([])).toThrow("audit.config");
  });
});
