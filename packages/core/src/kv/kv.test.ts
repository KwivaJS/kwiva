// KV facade — raw store, namespaces, tenancy (ADR-0019).

import { describe, expect, test } from "bun:test";

import { runWithTenant } from "../context/tenant-als";
import { createStore } from "../store/driver";
import { Kv } from "./kv";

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
});
