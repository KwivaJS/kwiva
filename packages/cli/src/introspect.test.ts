// Schema introspection — valibot shapes, purity, degradation.

import { describe, expect, test } from "bun:test";
import * as v from "valibot";

import { introspect } from "./introspect";

describe("introspect (valibot)", () => {
  test("primitives map to TS types", () => {
    expect(introspect(v.string())).toEqual({ ts: "string", pure: true });
    expect(introspect(v.number()).ts).toBe("number");
    expect(introspect(v.boolean()).ts).toBe("boolean");
    expect(introspect(v.bigint()).ts).toBe("bigint");
    expect(introspect(v.date()).ts).toBe("Date");
    expect(introspect(v.unknown()).ts).toBe("unknown");
  });

  test("objects emit readonly fields with optional detection", () => {
    const schema = v.object({
      title: v.string(),
      page: v.optional(v.number()),
      tags: v.optional(v.array(v.string())),
    });
    const result = introspect(schema);
    expect(result.pure).toBe(true);
    expect(result.ts).toContain('readonly "title": string;');
    expect(result.ts).toContain('readonly "page"?: number;');
    expect(result.ts).toContain('readonly "tags"?: ReadonlyArray<string>;');
  });

  test("unions, literals, enums, records, tuples", () => {
    expect(introspect(v.union([v.string(), v.number()]))).toEqual({
      ts: "string | number",
      pure: true,
    });
    expect(introspect(v.literal("a")).ts).toBe('"a"');
    expect(introspect(v.enum_({ A: "a", B: "b" })).ts).toBe('"a" | "b"');
    expect(introspect(v.picklist(["x", "y"])).ts).toBe('"x" | "y"');
    expect(introspect(v.record(v.string(), v.number())).ts).toBe(
      "Record<string, number>"
    );
    expect(introspect(v.tuple([v.string(), v.number()])).ts).toBe(
      "[string, number]"
    );
  });

  test("nullable/nullish widen; optional with default stays optional", () => {
    expect(introspect(v.nullable(v.string())).ts).toBe("string | null");
    expect(introspect(v.nullish(v.string())).ts).toBe(
      "string | null | undefined"
    );
    const schema = v.object({ page: v.optional(v.number(), 1) });
    expect(introspect(schema).ts).toContain('readonly "page"?: number;');
  });

  test("transforms taint purity (input precise, output unknown)", () => {
    const schema = v.pipe(
      v.string(),
      v.transform((value) => value.length)
    );
    const result = introspect(schema);
    expect(result.ts).toBe("string");
    expect(result.pure).toBe(false);
  });

  test("checks do not taint purity", () => {
    const schema = v.pipe(
      v.string(),
      v.check((value) => value.length > 0, "non-empty")
    );
    expect(introspect(schema)).toEqual({ ts: "string", pure: true });
  });

  test("unknown shapes degrade to unknown", () => {
    expect(introspect(undefined)).toEqual({ ts: "unknown", pure: true });
    expect(introspect(null)).toEqual({ ts: "unknown", pure: true });
    expect(introspect(42)).toEqual({ ts: "unknown", pure: true });
    expect(introspect({})).toEqual({ ts: "unknown", pure: true });
    expect(introspect(v.lazy(() => v.string()))).toEqual({
      ts: "unknown",
      pure: true,
    });
  });

  test("cycles degrade to unknown", () => {
    const schema: Record<string, unknown> = {
      "~standard": { vendor: "valibot", version: 1, validate: () => ({}) },
      type: "object",
      entries: {},
    };
    (schema["entries"] as Record<string, unknown>)["self"] = schema;
    expect(introspect(schema).ts).toContain("unknown");
  });
});
