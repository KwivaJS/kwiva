// Store drivers + encoding (ADR-0019, Keyv v6 engine).
//
// The former bundled `MemoryStore`/`FileStore` drivers were removed when the
// seam moved to Keyv; the `memory` and `file` (sqlite) adapters are selected
// through `createStore`, and all drivers speak the sealed StoreDriver contract.

import { describe, expect, test } from "bun:test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { createStore } from "./driver";
import { deserializeValue, serializeValue } from "./encoding";
import type { StoreDriver } from "./store-contract";

/** Close the sqlite file handle before removing its temp directory (Windows). */
async function close(store: StoreDriver): Promise<void> {
  const maybe = store as StoreDriver & { disconnect?: () => Promise<void> };
  if (typeof maybe.disconnect === "function") await maybe.disconnect();
}

describe("encoding", () => {
  test("Date and undefined round-trip", () => {
    const date = new Date("2026-01-01T00:00:00.000Z");
    expect(
      deserializeValue(serializeValue({ d: date, u: undefined as never }))
    ).toEqual({
      d: date,
      u: undefined,
    });
  });

  test("top-level undefined round-trip", () => {
    expect(deserializeValue(serializeValue(undefined))).toBeUndefined();
  });
});

describe("memory driver", () => {
  test("get/set/has/delete/clear/keys round-trip", async () => {
    const store = createStore({}, "kv");
    await store.set("a", "1", Date.now() + 10_000);
    expect((await store.get("a"))?.value).toBe("1");
    expect(await store.has("a")).toBe(true);
    expect(await store.keys()).toEqual(["a"]);
    await store.delete("a");
    expect(await store.get("a")).toBeUndefined();
    await store.set("b", "2");
    await store.clear();
    expect(await store.keys()).toEqual([]);
  });

  test("expired entries are pruned on read", async () => {
    const store = createStore({}, "kv");
    await store.set("old", "x", Date.now() - 1_000);
    expect(await store.get("old")).toBeUndefined();
    expect(await store.keys()).toEqual([]);
  });
});

describe("file (sqlite) driver", () => {
  // Temp directories stay under the OS temp folder: bun:sqlite keeps the
  // handle briefly after disconnect on Windows, so forced removal races.
  test("round-trip + persistence across instances", async () => {
    const dir = mkdtempSync(join(tmpdir(), "kwiva-store-"));
    const config = { driver: "file", file: { dir } };
    const a = createStore(config, "kv");
    await a.set("ns:key/with/slash", "value", Date.now() + 10_000);
    await close(a);
    const b = createStore(config, "kv");
    expect((await b.get("ns:key/with/slash"))?.value).toBe("value");
    await b.delete("ns:key/with/slash");
    expect(await b.get("ns:key/with/slash")).toBeUndefined();
    await close(b);
  });

  test("expired entries read as miss and are removed", async () => {
    const dir = mkdtempSync(join(tmpdir(), "kwiva-store-"));
    const store = createStore({ driver: "file", file: { dir } }, "kv");
    await store.set("old", "x", Date.now() - 1_000);
    expect(await store.get("old")).toBeUndefined();
    await close(store);
  });

  test("a disconnected store reopens on next use", async () => {
    const dir = mkdtempSync(join(tmpdir(), "kwiva-store-"));
    const config = { driver: "file", file: { dir } };
    const store = createStore(config, "kv");
    await store.set("k", "1");
    await close(store);
    await store.set("k", "2");
    expect((await store.get("k"))?.value).toBe("2");
    await close(store);
  });
});
