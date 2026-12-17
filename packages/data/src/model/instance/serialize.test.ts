// toJSON must be JSON-safe: bigints serialize as strings, dates as ISO.

import { describe, expect, test } from "bun:test";

import type { BoundModel } from "../types";
import { createInstance } from "./hydrate";

const bound = {
  ir: {
    fields: {
      amount: { name: "amount", column: "amount", kind: "bigint" },
      at: { name: "at", column: "at", kind: "dateTime" },
    },
    relations: {},
    options: {},
  },
  casts: undefined,
  accessors: undefined,
  computed: {},
} as unknown as BoundModel;

describe("serializeInstance", () => {
  test("serializes bigint and date to JSON-safe values", () => {
    const at = new Date("2026-01-02T03:04:05.000Z");
    const instance = createInstance(bound, { amount: 2n, at }, true);

    expect(instance.toJSON()).toEqual({
      amount: "2",
      at: "2026-01-02T03:04:05.000Z",
    });
    expect(() => JSON.stringify(instance)).not.toThrow();
  });
});
