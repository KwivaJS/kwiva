// Cache locks — leases, contention, expiry, extend, ownership, tenancy (ADR-0019).

import { describe, expect, setSystemTime, test } from "bun:test";

import { KwivaError } from "../errors";
import { createKeyvDriver } from "../store/keyv-adapter";
import { MemoryStore } from "../store/memory-driver";
import type { StoreDriver } from "../store/store-contract";
import { Cache } from "./cache";

const T0 = new Date("2026-01-01T00:00:00.000Z");

function at(offsetMs: number): Date {
  return new Date(T0.getTime() + offsetMs);
}

function pair(): { driver: MemoryStore; a: Cache; b: Cache } {
  const driver = new MemoryStore();
  return { driver, a: new Cache(driver), b: new Cache(driver) };
}

/** Same store without `increment`: the weaker fencing fallback. */
function withoutIncrement(base: MemoryStore): StoreDriver {
  return {
    get: (key) => base.get(key),
    set: (key, value, expiresAt) => base.set(key, value, expiresAt),
    delete: (key) => base.delete(key),
    has: (key) => base.has(key),
    clear: () => base.clear(),
    keys: (prefix) => base.keys(prefix),
    add: (key, value, expiresAt) => base.add(key, value, expiresAt),
    compareAndDelete: (key, value) => base.compareAndDelete(key, value),
    compareAndSet: (key, expected, value, expiresAt) =>
      base.compareAndSet(key, expected, value, expiresAt),
  };
}

describe("Cache.lock", () => {
  test("two caches over one store contend for the same key", async () => {
    const { a, b } = pair();
    const first = await a.lock("report").acquire();
    expect(first).toBeDefined();
    expect(await b.lock("report").acquire()).toBeUndefined();
    expect(await first?.release()).toBe(true);
    const second = await b.lock("report").acquire();
    expect(second).toBeDefined();
    expect(await second?.release()).toBe(true);
  });

  test("acquire(waitMs) retries until the holder releases", async () => {
    const { a, b } = pair();
    const first = await a.lock("report", { ttl: 60_000 }).acquire();
    const waiting = b.lock("report").acquire(2_000);
    setTimeout(() => void first?.release(), 25);
    const second = await waiting;
    expect(second).toBeDefined();
    await second?.release();
  });

  test("an expired lease frees the key", async () => {
    setSystemTime(T0);
    try {
      const { a, b } = pair();
      expect(await a.lock("k", { ttl: 1_000 }).acquire()).toBeDefined();
      setSystemTime(at(500));
      expect(await b.lock("k").acquire()).toBeUndefined();
      setSystemTime(at(1_500));
      expect(await b.lock("k").acquire()).toBeDefined();
    } finally {
      setSystemTime();
    }
  });

  test("the lock ttl defaults to the cache ttl", async () => {
    setSystemTime(T0);
    try {
      const { a, b } = pair();
      await a.lock("k").acquire();
      setSystemTime(at(30_000));
      expect(await b.lock("k").acquire()).toBeUndefined();
      setSystemTime(at(60_001));
      expect(await b.lock("k").acquire()).toBeDefined();
    } finally {
      setSystemTime();
    }
  });

  test("extend refreshes the lease; a lost handle cannot extend or release", async () => {
    setSystemTime(T0);
    try {
      const { a, b } = pair();
      const handle = await a.lock("k", { ttl: 1_000 }).acquire();
      expect(handle).toBeDefined();
      expect(await handle?.extend(10_000)).toBe(true);
      setSystemTime(at(5_000));
      expect(await b.lock("k").acquire()).toBeUndefined();
      setSystemTime(at(20_000));
      const next = await b.lock("k").acquire();
      expect(next).toBeDefined();
      expect(await handle?.extend()).toBe(false);
      expect(await handle?.release()).toBe(false);
      expect(await next?.release()).toBe(true);
    } finally {
      setSystemTime();
    }
  });

  test("release only deletes the caller's own lease", async () => {
    setSystemTime(T0);
    try {
      const { a, b } = pair();
      const stale = await a.lock("k", { ttl: 1_000 }).acquire();
      setSystemTime(at(1_500));
      const current = await b.lock("k").acquire();
      expect(current).toBeDefined();
      expect(await stale?.release()).toBe(false);
      expect(await b.lock("k").acquire()).toBeUndefined();
      expect(await current?.release()).toBe(true);
    } finally {
      setSystemTime();
    }
  });

  test("lock keys never shadow cache payload keys", async () => {
    const { a } = pair();
    await a.set("locks:job", "payload");
    const handle = await a.lock("job").acquire();
    expect(handle).toBeDefined();
    expect(await a.get("locks:job")).toBe("payload");
    await handle?.release();
  });

  test("locks are tenant-qualified", async () => {
    const driver = new MemoryStore();
    const acme = new Cache(driver, { tenant: "acme" });
    const globex = new Cache(driver, { tenant: "globex" });
    const a = await acme.lock("job").acquire();
    const b = await globex.lock("job").acquire();
    expect(a).toBeDefined();
    expect(b).toBeDefined();
    const keys = await driver.keys();
    expect(keys.some((key) => key.startsWith("kwiva:acme:cache-lock:"))).toBe(
      true
    );
    expect(keys.some((key) => key.startsWith("kwiva:globex:cache-lock:"))).toBe(
      true
    );
  });

  test("memory driver yields increasing numeric fencing tokens", async () => {
    const { a, b } = pair();
    const first = await a.lock("k").acquire();
    expect(first?.monotonic).toBe(true);
    expect(typeof first?.fencingToken).toBe("number");
    await first?.release();
    const second = await b.lock("k").acquire();
    expect(second?.fencingToken as number).toBeGreaterThan(
      first?.fencingToken as number
    );
    await second?.release();
  });

  test("without increment the owner is the token and fencing is not monotonic", async () => {
    const base = new MemoryStore();
    const cache = new Cache(withoutIncrement(base));
    const handle = await cache.lock("k", { owner: "worker-1" }).acquire();
    expect(handle?.monotonic).toBe(false);
    expect(handle?.fencingToken).toBe("worker-1");
    expect(await handle?.release()).toBe(true);
  });

  test("same-owner leases stay distinct without increment", async () => {
    setSystemTime(T0);
    try {
      const base = new MemoryStore();
      const cache = new Cache(withoutIncrement(base));
      const stale = await cache
        .lock("k", { ttl: 1_000, owner: "worker" })
        .acquire();
      setSystemTime(at(1_500));
      const current = await cache.lock("k", { owner: "worker" }).acquire();
      expect(current).toBeDefined();
      expect(await stale?.release()).toBe(false);
      expect(await current?.release()).toBe(true);
    } finally {
      setSystemTime();
    }
  });

  test("a Keyv-backed driver rejects acquire with CAPABILITY", async () => {
    const store = createKeyvDriver({ driver: "memory" }, "cache");
    try {
      const cache = new Cache(store);
      const error = await cache
        .lock("k")
        .acquire()
        .catch((cause: unknown) => cause);
      expect(error).toBeInstanceOf(KwivaError);
      expect((error as KwivaError).code).toBe("CAPABILITY");
    } finally {
      await store.disconnect?.();
    }
  });

  test("lock ttl must be positive", () => {
    const cache = new Cache(new MemoryStore(), { defaultTtl: 0 });
    expect(() => cache.lock("k")).toThrow(/ttl/);
    expect(() => cache.lock("k", { ttl: -1 })).toThrow(/ttl/);
  });
});
