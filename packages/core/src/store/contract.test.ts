// Shared StoreDriver contract suite (ADR-0019).
//
// Runs against the native memory driver and the Keyv memory adapter (the
// external codec path; file/redis/postgres reuse that same adapter).

import { describe, expect, test } from "bun:test";

import { createStore } from "./driver";
import { createKeyvDriver } from "./keyv-adapter";
import type { StoreDriver } from "./store-contract";

type Factory = () => StoreDriver;

function contract(name: string, make: Factory): void {
  describe(`StoreDriver contract (${name})`, () => {
    test("miss → write → read → has → delete", async () => {
      const store = make();
      expect(await store.get("missing")).toBeUndefined();
      expect(await store.has("missing")).toBe(false);
      await store.set("k", "v");
      expect((await store.get("k"))?.value).toBe("v");
      expect(await store.has("k")).toBe(true);
      expect(await store.delete("k")).toBe(true);
      expect(await store.delete("k")).toBe(false);
      expect(await store.get("k")).toBeUndefined();
      await store.clear();
    });

    test("values round-trip (Date + nested)", async () => {
      const store = make();
      const value = {
        when: new Date("2026-01-01T00:00:00.000Z"),
        nested: [1, "two", { three: true }],
      };
      await store.set("v", value);
      expect((await store.get("v"))?.value).toEqual(value);
      await store.clear();
    });

    test("expiry is lazy-pruned from reads and keys", async () => {
      const store = make();
      await store.set("live", 1, Date.now() + 10_000);
      await store.set("dead", 2, Date.now() - 1);
      expect(await store.get("dead")).toBeUndefined();
      expect(await store.keys()).toEqual(["live"]);
      await store.clear();
    });

    test("keys(prefix) filters identities", async () => {
      const store = make();
      await store.set("a:1", 1);
      await store.set("a:2", 2);
      await store.set("b:1", 3);
      expect(await store.keys("a:")).toEqual(["a:1", "a:2"]);
      await store.clear();
    });

    test("batch read/write when supported", async () => {
      const store = make();
      if (store.setMany === undefined || store.getMany === undefined) return;
      await store.setMany([
        ["a", { n: 1 }],
        ["b", { n: 2 }],
      ]);
      const [a, b, missing] = await store.getMany(["a", "b", "missing"]);
      expect(a?.value).toEqual({ n: 1 });
      expect(b?.value).toEqual({ n: 2 });
      expect(missing).toBeUndefined();
      await store.clear();
    });

    test("increment when supported", async () => {
      const store = make();
      if (store.increment === undefined) return;
      expect(await store.increment("counter", 2)).toBe(2);
      expect(await store.increment("counter", 3)).toBe(5);
      expect((await store.get("counter"))?.value).toBe(5);
      await store.clear();
    });

    test("atomic add (set-if-absent) when supported", async () => {
      const store = make();
      if (store.add === undefined) return;
      const expiresAt = Date.now() + 10_000;
      expect(await store.add("lease", "a", expiresAt)).toBe(true);
      expect(await store.add("lease", "b", expiresAt)).toBe(false);
      expect((await store.get("lease"))?.value).toBe("a");
      await store.set("dead", "old", Date.now() - 1);
      expect(await store.add("dead", "new")).toBe(true);
      expect((await store.get("dead"))?.value).toBe("new");
      await store.clear();
    });

    test("compare-and-delete when supported", async () => {
      const store = make();
      if (store.compareAndDelete === undefined) return;
      await store.set("lease", "a");
      expect(await store.compareAndDelete("lease", "b")).toBe(false);
      expect(await store.compareAndDelete("lease", "a")).toBe(true);
      expect(await store.get("lease")).toBeUndefined();
      await store.clear();
    });

    test("compare-and-set when supported", async () => {
      const store = make();
      if (store.compareAndSet === undefined) return;
      await store.set("lease", "a");
      expect(await store.compareAndSet("lease", "wrong", "b")).toBe(false);
      expect(
        await store.compareAndSet("lease", "a", "b", Date.now() + 10_000)
      ).toBe(true);
      const entry = await store.get("lease");
      expect(entry?.value).toBe("b");
      expect(entry?.expiresAt).toBeGreaterThan(Date.now());
      await store.clear();
    });

    test("disconnect when supported (reopens on next use)", async () => {
      const store = make();
      if (store.disconnect === undefined) return;
      await store.set("k", "before");
      await store.disconnect();
      await store.set("k", "after");
      expect((await store.get("k"))?.value).toBe("after");
      await store.disconnect();
    });
  });
}

contract("memory", () => createStore({ driver: "memory" }, "kv"));
contract("keyv-memory", () => createKeyvDriver({ driver: "memory" }, "kv"));
