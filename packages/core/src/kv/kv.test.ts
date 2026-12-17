// KV facade — raw store, namespaces, tenancy (ADR-0019).

import { describe, expect, setSystemTime, test } from "bun:test";

import { runWithTenant } from "../context/tenant-als";
import { createStore } from "../store/driver";
import { MemoryStore } from "../store/memory-driver";
import { Kv, createKv } from "./kv";

describe("Kv", () => {
  test("set/get/delete/has round-trip", async () => {
    const kv = new Kv(createStore({}, "kv"));
    await kv.set("lock:cleanup", { pid: 7 });
    expect(await kv.has("lock:cleanup")).toBe(true);
    expect(await kv.get("lock:cleanup")).toEqual({ pid: 7 });
    await kv.delete("lock:cleanup");
    expect(await kv.has("lock:cleanup")).toBe(false);
  });

  test("namespace() isolates keys", async () => {
    const kv = new Kv(createStore({}, "kv"));
    const a = kv.namespace("ledger");
    const b = kv.namespace("chat");
    await a.set("watermark", 1);
    expect(await a.get("watermark")).toBe(1);
    expect(await b.get("watermark")).toBeUndefined();
  });

  test("tenant scope isolates namespace keys", async () => {
    const kv = new Kv(createStore({}, "kv"));
    await runWithTenant({ tenantId: "acme" }, async () => {
      await kv.namespace("ledger").set("watermark", 42);
    });
    await runWithTenant({ tenantId: "globex" }, async () => {
      expect(await kv.namespace("ledger").get("watermark")).toBeUndefined();
    });
  });

  test("clear() only deletes the current tenant's namespace", async () => {
    const kv = new Kv(createStore({}, "kv"));
    await runWithTenant({ tenantId: "acme" }, () => kv.set("k", "acme"));
    await runWithTenant({ tenantId: "globex" }, () => kv.set("k", "globex"));
    await runWithTenant({ tenantId: "acme" }, () => kv.clear());
    await runWithTenant({ tenantId: "acme" }, async () => {
      expect(await kv.get("k")).toBeUndefined();
    });
    await runWithTenant({ tenantId: "globex" }, async () => {
      expect(await kv.get("k")).toBe("globex");
    });
  });

  test("two instances with the same key are isolated", async () => {
    const a = createKv();
    const b = createKv();
    await a.set("session", "a");
    await b.set("session", "b");
    expect(await a.get("session")).toBe("a");
    expect(await b.get("session")).toBe("b");
    await a.driver.disconnect?.();
    await b.driver.disconnect?.();
  });

  test("explicit tenant option isolates instances sharing a driver", async () => {
    const driver = new MemoryStore();
    const acme = new Kv(driver, { tenant: "acme" });
    const globex = new Kv(driver, { tenant: "globex" });
    await acme.set("k", 1);
    await globex.set("k", 2);
    expect(await acme.get("k")).toBe(1);
    expect(await globex.get("k")).toBe(2);
    await driver.disconnect();
  });

  test("TTL expires against a fake clock", async () => {
    setSystemTime(new Date("2026-01-01T00:00:00.000Z"));
    try {
      const kv = new Kv(new MemoryStore(), { defaultTtl: 1_000 });
      await kv.set("k", "v");
      setSystemTime(new Date("2026-01-01T00:00:00.500Z"));
      expect(await kv.get("k")).toBe("v");
      setSystemTime(new Date("2026-01-01T00:00:01.500Z"));
      expect(await kv.get("k")).toBeUndefined();
    } finally {
      setSystemTime();
    }
  });

  test("increment() counts and preserves the TTL", async () => {
    setSystemTime(new Date("2026-01-01T00:00:00.000Z"));
    try {
      const kv = new Kv(new MemoryStore());
      await kv.set("hits", 1, { ttl: 1_000 });
      expect(await kv.increment("hits", 2)).toBe(3);
      setSystemTime(new Date("2026-01-01T00:00:00.500Z"));
      expect(await kv.get("hits")).toBe(3);
      setSystemTime(new Date("2026-01-01T00:00:01.500Z"));
      expect(await kv.get("hits")).toBeUndefined();
    } finally {
      setSystemTime();
    }
  });
});
