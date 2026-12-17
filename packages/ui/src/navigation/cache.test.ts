// Bounded route cache: LRU eviction and freshness windows.

import { afterEach, describe, expect, test } from "bun:test";

import { invalidateRoute, readRouteCache, writeRouteCache } from "./cache";

const FOREVER = Number.POSITIVE_INFINITY;

afterEach(() => {
  invalidateRoute();
});

describe("route cache bounds", () => {
  test("evicts the least recently used entry beyond the cap", () => {
    for (let index = 0; index < 100; index += 1) {
      writeRouteCache(`/page-${index}`, { index });
    }
    // Touch the oldest entry so it is no longer the eviction candidate.
    expect(readRouteCache("/page-0", FOREVER, Date.now())).toBeDefined();
    writeRouteCache("/page-100", { index: 100 });
    expect(readRouteCache("/page-1", FOREVER, Date.now())).toBeUndefined();
    expect(readRouteCache("/page-0", FOREVER, Date.now())).toBeDefined();
    expect(readRouteCache("/page-100", FOREVER, Date.now())).toBeDefined();
  });

  test("expired entries are misses", () => {
    writeRouteCache("/fresh", { ok: true }, { gcTime: 10 });
    expect(readRouteCache("/fresh", FOREVER, Date.now() + 50)).toBeUndefined();
  });
});
