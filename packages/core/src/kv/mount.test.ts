// KV mounts — subtree routing, nesting, config install and reset.

import { afterEach, describe, expect, setSystemTime, test } from "bun:test";

import { runWithTenant } from "../context/tenant-als";
import { MemoryStore } from "../store/memory-driver";
import { getKv, initKv, Kv, resetKv } from "./kv";

afterEach(() => resetKv());

describe("Kv mounts", () => {
  test("mount/unmount routes a subtree to its driver", async () => {
    const root = new MemoryStore();
    const sessions = new MemoryStore();
    const kv = new Kv(root);
    kv.mount("sessions", sessions);
    expect(kv.mounts()).toEqual(["sessions"]);

    await kv.set("sessions:a", 1);
    await kv.set("other", 2);
    expect(await kv.get("sessions:a")).toBe(1);
    expect(await sessions.keys()).toEqual(["sessions:a"]);
    expect(await root.keys()).toEqual(["app:other"]);

    expect(kv.unmount("sessions")).toBe(true);
    expect(kv.unmount("sessions")).toBe(false);
    expect(kv.mounts()).toEqual([]);
    expect(await kv.get("sessions:a")).toBeUndefined();
  });

  test("prefix isolation keeps sibling keys apart", async () => {
    const mounted = new MemoryStore();
    const kv = new Kv(new MemoryStore());
    kv.mount("cache", mounted);

    await kv.set("cache:key", "in-mount");
    await kv.set("cacheable", "root");
    expect(await mounted.keys()).toEqual(["cache:key"]);
    expect(await kv.get("cache:key")).toBe("in-mount");
    expect(await kv.get("cacheable")).toBe("root");
  });

  test("nested mounts route by longest prefix", async () => {
    const outer = new MemoryStore();
    const inner = new MemoryStore();
    const kv = new Kv(new MemoryStore());
    kv.mount("a", outer).mount("a:b", inner);

    await kv.set("a:x", 1);
    await kv.set("a:b:y", 2);
    expect(await outer.keys()).toEqual(["a:x"]);
    expect(await inner.keys()).toEqual(["a:b:y"]);
    expect(await kv.get("a:x")).toBe(1);
    expect(await kv.get("a:b:y")).toBe(2);
  });

  test("config-driven mounts install on construction and initKv", async () => {
    const kv = new Kv(new MemoryStore(), {
      mounts: { sessions: { driver: "memory" } },
    });
    expect(kv.mounts()).toEqual(["sessions"]);
    await kv.set("sessions:token", "t");
    expect(await kv.get("sessions:token")).toBe("t");
    kv.disconnectMounts();

    initKv({
      mounts: { locks: { driver: "memory", options: { defaultTtl: 1_000 } } },
    });
    expect(getKv().mounts()).toEqual(["locks"]);
  });

  test("resetKv clears mounts between apps", () => {
    initKv({ mounts: { sessions: { driver: "memory" } } });
    expect(getKv().mounts()).toEqual(["sessions"]);
    resetKv();
    expect(getKv().mounts()).toEqual([]);
  });

  test("mount keys keep the tenant scope", async () => {
    const mounted = new MemoryStore();
    const kv = new Kv(new MemoryStore());
    kv.mount("sessions", mounted);

    await runWithTenant({ tenantId: "acme" }, () => kv.set("sessions:k", 1));
    await runWithTenant({ tenantId: "globex" }, async () => {
      expect(await kv.get("sessions:k")).toBeUndefined();
    });
    expect(await mounted.keys()).toEqual(["sessions:acme:k"]);
  });

  test("namespace views route through mounts", async () => {
    const mounted = new MemoryStore();
    const kv = new Kv(new MemoryStore());
    kv.mount("ledger", mounted);

    await kv.namespace("ledger").set("watermark", 7);
    expect(await kv.namespace("ledger").get("watermark")).toBe(7);
    expect(await mounted.keys()).toEqual(["ledger:watermark"]);
  });

  test("mount TTL option overrides the facade default", async () => {
    setSystemTime(new Date("2026-01-01T00:00:00.000Z"));
    try {
      const kv = new Kv(new MemoryStore(), { defaultTtl: 1_000 });
      kv.mount("short", new MemoryStore(), { defaultTtl: 0 });
      await kv.set("short:k", "kept");
      await kv.set("root:k", "expires");
      setSystemTime(new Date("2026-01-01T00:00:02.000Z"));
      expect(await kv.get("short:k")).toBe("kept");
      expect(await kv.get("root:k")).toBeUndefined();
    } finally {
      setSystemTime();
    }
  });
});
