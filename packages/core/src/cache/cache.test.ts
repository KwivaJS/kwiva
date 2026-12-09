// Cache facade — TTL, tags, stampede singleflight, tenancy (ADR-0019).

import { describe, expect, test } from "bun:test";

import { runWithTenant } from "../context/tenant-als";
import {
  createStore,
  registerStoreDriver,
  unregisterStoreDriver,
} from "../store/driver";
import { Cache, initCache, resetCache } from "./cache";

describe("Cache", () => {
  test("replacing or resetting the cache disconnects the previous store", () => {
    let disconnects = 0;
    registerStoreDriver("disconnect-probe", () => ({
      get: async () => undefined,
      set: async () => {},
      delete: async () => {},
      has: async () => false,
      clear: async () => {},
      keys: async () => [],
      disconnect: () => {
        disconnects += 1;
      },
    }));
    try {
      initCache({ driver: "disconnect-probe" });
      initCache({ driver: "disconnect-probe" });
      expect(disconnects).toBe(1);
      resetCache();
      expect(disconnects).toBe(2);
    } finally {
      unregisterStoreDriver("disconnect-probe");
      resetCache();
    }
  });

  test("set/get/delete round-trip (Date + nested)", async () => {
    const cache = new Cache(createStore({}, "cache"));
    const when = new Date();
    await cache.set("k", { when, n: 1 });
    expect(await cache.get("k")).toEqual({ when, n: 1 });
    await cache.delete("k");
    expect(await cache.get("k")).toBeUndefined();
  });

  test("wrap() calls the factory once for concurrent callers (singleflight)", async () => {
    const cache = new Cache(createStore({}, "cache"));
    let calls = 0;
    const factory = async () => {
      calls += 1;
      await new Promise((r) => setTimeout(r, 10));
      return calls;
    };
    const [a, b, c] = await Promise.all([
      cache.wrap("x", factory),
      cache.wrap("x", factory),
      cache.wrap("x", factory),
    ]);
    expect(a).toBe(1);
    expect(b).toBe(1);
    expect(c).toBe(1);
    expect(calls).toBe(1);
  });

  test("invalidateTags() purges only tagged keys", async () => {
    const cache = new Cache(createStore({}, "cache"));
    await cache.set("a", 1, { tags: ["posts"] });
    await cache.set("b", 2, { tags: ["posts"] });
    await cache.set("c", 3);
    const deleted = await cache.invalidateTags(["posts"]);
    expect(deleted).toBe(2);
    expect(await cache.get("a")).toBeUndefined();
    expect(await cache.get("b")).toBeUndefined();
    expect(await cache.get("c")).toBe(3);
  });

  test("tenant scope isolates keys and tag invalidation", async () => {
    const cache = new Cache(createStore({}, "cache"));
    await runWithTenant({ tenantId: "acme" }, async () => {
      await cache.set("k", "acme", { tags: ["posts"] });
    });
    await runWithTenant({ tenantId: "globex" }, async () => {
      expect(await cache.get("k")).toBeUndefined();
      await cache.set("k", "globex", { tags: ["posts"] });
    });
    await runWithTenant({ tenantId: "acme" }, async () => {
      expect(await cache.get("k")).toBe("acme");
      await cache.invalidateTags(["posts"]);
      expect(await cache.get("k")).toBeUndefined();
    });
    await runWithTenant({ tenantId: "globex" }, async () => {
      expect(await cache.get("k")).toBe("globex");
    });
  });

  test("default TTL applies when ttl is omitted", async () => {
    const cache = new Cache(createStore({}, "cache"), { defaultTtl: 5 });
    await cache.set("short", "v");
    await new Promise((r) => setTimeout(r, 10));
    expect(await cache.get("short")).toBeUndefined();
  });

  test("swr serves stale through waitUntil and refreshes in background", async () => {
    const tasks: Promise<unknown>[] = [];
    const cache = new Cache(createStore({}, "cache"), {
      defaultTtl: 5,
      swrGraceMs: 1_000,
      waitUntil: (task) => void tasks.push(task),
    });
    let calls = 0;
    const factory = async () => ++calls;
    expect(await cache.wrap("k", factory, { swr: true })).toBe(1);
    await new Promise((r) => setTimeout(r, 10));
    expect(await cache.wrap("k", factory, { swr: true })).toBe(1);
    await Promise.all(tasks);
    expect(await cache.wrap("k", factory, { swr: true })).toBe(2);
  });

  test("swr blocks for one call when the host has no waitUntil", async () => {
    const cache = new Cache(createStore({}, "cache"), { defaultTtl: 5 });
    let calls = 0;
    const factory = async () => ++calls;
    expect(await cache.wrap("k", factory, { swr: true })).toBe(1);
    await new Promise((r) => setTimeout(r, 10));
    expect(await cache.wrap("k", factory, { swr: true })).toBe(2);
  });
});
