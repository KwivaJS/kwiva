import { describe, expect, test } from "bun:test";

import {
  coerceFieldValue,
  formFieldsOf,
  initialValueOf,
  type FormField,
} from "./resource-form";

function field(overrides: Partial<FormField> = {}): FormField {
  return {
    name: "title",
    kind: "string",
    nullable: false,
    primaryKey: false,
    hasDefault: false,
    ...overrides,
  };
}

describe("generated resource forms", () => {
  test("system, primary-key and tenant fields are not editable", () => {
    const fields = [
      field({ name: "id", primaryKey: true }),
      field({ name: "createdAt" }),
      field({ name: "tenantId" }),
      field({ name: "title" }),
      field({ name: "views", kind: "integer" }),
    ];
    expect(formFieldsOf(fields, "tenantId").map((entry) => entry.name)).toEqual(
      ["title", "views"]
    );
  });

  test("values are coerced by IR kind", () => {
    expect(coerceFieldValue("integer", "5")).toBe(5);
    expect(coerceFieldValue("integer", "")).toBeNull();
    expect(coerceFieldValue("float", "1.5")).toBe(1.5);
    expect(coerceFieldValue("boolean", "true")).toBe(true);
    expect(coerceFieldValue("boolean", true)).toBe(true);
    expect(coerceFieldValue("json", '{"a":1}')).toEqual({ a: 1 });
    expect(coerceFieldValue("json", "")).toBeNull();
    expect(coerceFieldValue("string", "hello")).toBe("hello");
  });

  test("invalid numbers and JSON fail loudly instead of being sent", () => {
    expect(() => coerceFieldValue("integer", "x")).toThrow(TypeError);
    expect(() => coerceFieldValue("float", "x")).toThrow(TypeError);
    expect(() => coerceFieldValue("json", "{")).toThrow();
  });

  test("record values seed controls in their input formats", () => {
    const published = field({ name: "publishedAt", kind: "dateTime" });
    expect(initialValueOf(published, "2026-01-02T03:04:05.000Z")).toBe(
      "2026-01-02T03:04"
    );
    expect(
      initialValueOf(field({ kind: "date" }), "2026-01-02T03:04:05Z")
    ).toBe("2026-01-02");
    expect(initialValueOf(field({ kind: "boolean" }), null)).toBe(false);
    expect(initialValueOf(field({ kind: "boolean" }), true)).toBe(true);
    expect(initialValueOf(field({ kind: "json" }), { a: 1 })).toBe(
      '{\n  "a": 1\n}'
    );
    expect(initialValueOf(field(), undefined)).toBe("");
  });
});
