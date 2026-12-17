// Snapshots must be detached: mutating a JSON attribute in place has to be
// visible as dirty against the original.

import { describe, expect, test } from "bun:test";

import type { BoundModel } from "../types";
import { cloneSnapshot, snapshot, valuesEqual } from "./diff";

const bound = {
  ir: {
    fields: {
      meta: { name: "meta", column: "meta", kind: "json" },
      count: { name: "count", column: "count", kind: "integer" },
      at: { name: "at", column: "at", kind: "dateTime" },
      amount: { name: "amount", column: "amount", kind: "bigint" },
    },
    relations: {},
  },
} as unknown as BoundModel;

describe("snapshot", () => {
  test("detaches nested JSON so in-place mutation is visible", () => {
    const instance: Record<string, unknown> = {
      meta: { tags: ["a"], nested: { n: 1 } },
      count: 1,
    };
    const original = snapshot(instance, bound);
    (instance["meta"] as { tags: string[]; nested: { n: number } }).nested.n =
      2;
    (instance["meta"] as { tags: string[] }).tags.push("b");

    expect(original["meta"]).toEqual({ tags: ["a"], nested: { n: 1 } });
    expect(valuesEqual(original["meta"], instance["meta"])).toBe(false);
  });

  test("clones dates and bigints without losing identity semantics", () => {
    const date = new Date("2026-01-01T00:00:00.000Z");
    const instance: Record<string, unknown> = { at: date, amount: 2n };
    const original = snapshot(instance, bound);
    date.setUTCFullYear(2027);

    expect((original["at"] as Date).getUTCFullYear()).toBe(2026);
    expect(original["amount"]).toBe(2n);
  });

  test("cloneSnapshot returns a detached record", () => {
    const source = { meta: { n: 1 } };
    const clone = cloneSnapshot(source);
    (source.meta as { n: number }).n = 2;
    expect(clone["meta"]).toEqual({ n: 1 });
  });
});
