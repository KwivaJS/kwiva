// `cached()` — function-level memoization through the core cache.

import { beforeEach, describe, expect, test } from "bun:test";
import { getCache, resetCache } from "@kwivajs/core";

import { cached } from "./cached";

beforeEach(() => {
  resetCache();
});

describe("cached", () => {
  test("memoizes by explicit key", async () => {
    let calls = 0;
    const double = cached(
      (n: number) => {
        calls++;
        return n * 2;
      },
      { key: "double", maxAge: 60 }
    );
    expect(await double(2)).toBe(4);
    expect(await double(3)).toBe(4);
    expect(calls).toBe(1);
  });

  test("derives the key from arguments", async () => {
    let calls = 0;
    const echo = cached((n: number) => {
      calls++;
      return n;
    });
    expect(await echo(1)).toBe(1);
    expect(await echo(2)).toBe(2);
    expect(await echo(1)).toBe(1);
    expect(calls).toBe(2);
  });

  test("tags support invalidation", async () => {
    let calls = 0;
    const fn = cached(() => ++calls, { key: "tagged", tags: ["group"] });
    await fn();
    await fn();
    expect(calls).toBe(1);
    await getCache().invalidateTags(["group"]);
    await fn();
    expect(calls).toBe(2);
  });

  test("concurrent misses share one computation", async () => {
    let calls = 0;
    const slow = cached(
      async () => {
        calls++;
        await new Promise((resolve) => setTimeout(resolve, 10));
        return calls;
      },
      { key: "slow" }
    );
    expect(await Promise.all([slow(), slow()])).toEqual([1, 1]);
    expect(calls).toBe(1);
  });
});
