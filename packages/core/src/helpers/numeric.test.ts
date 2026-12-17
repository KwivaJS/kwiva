import { describe, expect, test } from "bun:test";

import {
  clamp,
  days,
  hours,
  integer,
  isDefined,
  isNil,
  minutes,
  numeric,
  omit,
  once,
  pick,
  seconds,
  sleep,
  toArray,
  weeks,
} from "./index";

describe("numeric helpers", () => {
  test("numeric parses numbers and numeric strings", () => {
    expect(numeric(42)).toBe(42);
    expect(numeric("42")).toBe(42);
    expect(numeric(" 4.5 ")).toBe(4.5);
    expect(numeric(10n)).toBe(10);
  });

  test("numeric rejects NaN, Infinity and non-numeric values", () => {
    expect(numeric(Number.NaN)).toBeUndefined();
    expect(numeric(Number.POSITIVE_INFINITY)).toBeUndefined();
    expect(numeric("nope")).toBeUndefined();
    expect(numeric("")).toBeUndefined();
    expect(numeric(null)).toBeUndefined();
    expect(numeric({})).toBeUndefined();
  });

  test("numeric applies fallback and bounds", () => {
    expect(numeric("x", { fallback: 7 })).toBe(7);
    expect(numeric(0, { fallback: 7 })).toBe(0);
    expect(numeric(9, { max: 5 })).toBe(5);
    expect(numeric(-1, { min: 0 })).toBe(0);
  });

  test("integer truncates toward zero", () => {
    expect(integer("4.9")).toBe(4);
    expect(integer(-4.9)).toBe(-4);
    expect(integer("x")).toBeUndefined();
  });

  test("clamp constrains to the inclusive range", () => {
    expect(clamp(5, 0, 10)).toBe(5);
    expect(clamp(-5, 0, 10)).toBe(0);
    expect(clamp(50, 0, 10)).toBe(10);
  });
});

describe("generic helpers", () => {
  test("isDefined / isNil", () => {
    expect(isDefined(0)).toBe(true);
    expect(isDefined("")).toBe(true);
    expect(isDefined(null)).toBe(false);
    expect(isDefined(undefined)).toBe(false);
    expect(isNil(null)).toBe(true);
    expect(isNil(undefined)).toBe(true);
    expect(isNil(false)).toBe(false);
  });

  test("toArray always returns a fresh array", () => {
    expect(toArray(undefined)).toEqual([]);
    expect(toArray(null)).toEqual([]);
    expect(toArray("a")).toEqual(["a"]);
    const input = ["a", "b"];
    const output = toArray(input);
    expect(output).toEqual(input);
    expect(output).not.toBe(input);
  });

  test("pick and omit copy the requested keys", () => {
    const source = { a: 1, b: "two", c: true };
    expect(pick(source, ["a", "c"])).toEqual({ a: 1, c: true });
    expect(omit(source, ["b"])).toEqual({ a: 1, c: true });
    // The source is never mutated.
    expect(source).toEqual({ a: 1, b: "two", c: true });
  });

  test("once caches the first result", () => {
    let calls = 0;
    const init = once((value: number) => {
      calls += 1;
      return value * 2;
    });
    expect(init(2)).toBe(4);
    expect(init(10)).toBe(4);
    expect(calls).toBe(1);
  });
});

describe("duration helpers", () => {
  test("builders return milliseconds", () => {
    expect(seconds(1)).toBe(1_000);
    expect(minutes(1)).toBe(60_000);
    expect(hours(1)).toBe(3_600_000);
    expect(days(1)).toBe(86_400_000);
    expect(weeks(1)).toBe(604_800_000);
  });

  test("sleep resolves after the delay", async () => {
    const start = Date.now();
    await sleep(5);
    expect(Date.now() - start).toBeGreaterThanOrEqual(4);
  });
});
