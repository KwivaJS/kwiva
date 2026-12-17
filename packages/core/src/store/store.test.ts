// Store drivers + encoding (ADR-0019, Keyv v6 engine).
//
// The native memory driver keeps raw values; the Keyv-backed drivers (file /
// sqlite, redis, postgres) own the versioned codec. All drivers speak the
// sealed StoreDriver contract, exercised by ./contract.test.ts.

import { describe, expect, test } from "bun:test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { createStore } from "./driver";
import { deserializeValue, serializeValue } from "./encoding";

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

  test("version tag is written and legacy payloads still decode", () => {
    expect(JSON.parse(serializeValue({ a: 1 }))).toMatchObject({
      __kwivaCodec: 1,
    });
    expect(deserializeValue(JSON.stringify({ a: 1 }))).toEqual({ a: 1 });
  });

  test("cyclic values are rejected with a clear error", () => {
    const loop: Record<string, unknown> = {};
    loop["self"] = loop;
    expect(() => serializeValue(loop)).toThrow(/cyclic/);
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

  test("stores values by reference (no JSON round-trip)", async () => {
    const store = createStore({}, "kv");
    const value = { when: new Date(), nested: { n: 1 } };
    await store.set("raw", value);
    const entry = await store.get("raw");
    expect(entry?.value).toBe(value);
    expect((entry?.value as typeof value).when).toBe(value.when);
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
    await a.disconnect?.();
    const b = createStore(config, "kv");
    expect((await b.get("ns:key/with/slash"))?.value).toBe("value");
    await b.delete("ns:key/with/slash");
    expect(await b.get("ns:key/with/slash")).toBeUndefined();
    await b.disconnect?.();
  });

  test("expired entries read as miss and are removed", async () => {
    const dir = mkdtempSync(join(tmpdir(), "kwiva-store-"));
    const store = createStore({ driver: "file", file: { dir } }, "kv");
    await store.set("old", "x", Date.now() - 1_000);
    expect(await store.get("old")).toBeUndefined();
    await store.disconnect?.();
  });

  test("a disconnected store reopens on next use", async () => {
    const dir = mkdtempSync(join(tmpdir(), "kwiva-store-"));
    const config = { driver: "file", file: { dir } };
    const store = createStore(config, "kv");
    await store.set("k", "1");
    await store.disconnect?.();
    await store.set("k", "2");
    expect((await store.get("k"))?.value).toBe("2");
    await store.disconnect?.();
  });
});
