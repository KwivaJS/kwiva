import { beforeEach, describe, expect, test } from "bun:test";

import type { FileMeta, StorageAdapter } from "./contracts";
import { Disk } from "./disk";
import { StorageError } from "./errors";
import { scopeKey } from "./scope";
import { initStorage, resetStorage } from "./storage";
import { createStorage } from "./value";

const memoryConfig = {
  default: "memory",
  disks: { memory: { driver: "memory" as const } },
};

function baseAdapter(): StorageAdapter {
  return {
    name: "test",
    capabilities: {
      publicUrl: false,
      signedUrl: { supported: false },
      signedUpload: { supported: false, maxSize: false, contentType: false },
    },
    upload: async (key) => ({ key, size: 0, contentType: "text/plain" }),
    download: async (key) => ({
      key,
      size: 0,
      contentType: "text/plain",
      name: key,
      type: "text/plain",
      arrayBuffer: async () => new ArrayBuffer(0),
      text: async () => "x",
      stream: () => new ReadableStream(),
      blob: async () => new Blob(),
    }),
    head: async (key) => ({ key, size: 0, contentType: "text/plain" }),
    exists: async () => false,
    delete: async () => undefined,
    copy: async () => undefined,
    move: async () => undefined,
    list: async () => ({ items: [] }),
    listAll: async () => [],
    search: async () => [],
    url: async () => "https://example.test/x",
    signedUrl: async () => "https://example.test/x",
    signedUploadUrl: async () => ({
      method: "PUT",
      url: "https://example.test/upload",
    }),
  };
}

function adapterReturning(key: string): StorageAdapter {
  const meta: FileMeta = { key, size: 0, contentType: "text/plain" };
  return {
    ...baseAdapter(),
    upload: async () => meta,
    download: async () => ({
      ...meta,
      name: meta.key,
      type: meta.contentType,
      arrayBuffer: async () => new ArrayBuffer(0),
      text: async () => "x",
      stream: () => new ReadableStream(),
      blob: async () => new Blob(),
    }),
    head: async () => meta,
    list: async () => ({ items: [meta] }),
    listAll: async () => [meta],
    search: async () => [meta],
  };
}

describe("createStorage value object", () => {
  beforeEach(() => resetStorage());

  test("production default does not record any calls", async () => {
    const store = createStorage(memoryConfig);
    await store.put("a.txt", "value");
    await store.get("a.txt");
    await store.delete("a.txt");
    expect(store.disk().calls()).toEqual([]);

    const shared = initStorage(memoryConfig);
    await shared.put("b.txt", "value");
    expect(shared.disk().calls()).toEqual([]);
  });

  test("recording() captures calls and exposes assertions", async () => {
    const store = createStorage(memoryConfig);
    const view = store.recording();
    await view.disk.put("a.txt", "hello", { contentType: "text/plain" });
    await view.disk.get("a.txt");
    expect(view.calls.map((call) => call.method)).toEqual(["put", "get"]);
    await expect(
      view.assertUploaded("a.txt", {
        body: "hello",
        contentType: "text/plain",
      })
    ).resolves.toBeUndefined();
    await expect(view.assertExists("a.txt")).resolves.toBeUndefined();
    await view.disk.delete("a.txt");
    await expect(view.assertDeleted("a.txt")).resolves.toBeUndefined();
    view.reset();
    expect(view.calls).toEqual([]);
    await expect(view.assertMissing("a.txt")).resolves.toBeUndefined();
  });

  test("withTenant scopes default methods, disks and file handles", async () => {
    const store = createStorage({
      ...memoryConfig,
      tenant: { scoped: true, prefix: "tenants" },
    });
    const acme = store.withTenant("acme");
    const globex = store.withTenant("globex");
    await acme.put("a.txt", "acme");
    await globex.put("a.txt", "globex");
    await expect((await acme.get("a.txt")).text()).resolves.toBe("acme");
    await expect((await globex.get("a.txt")).text()).resolves.toBe("globex");
    expect((await acme.listAll()).map((file) => file.key)).toEqual([
      "tenants/acme/a.txt",
    ]);
    expect((await globex.disk().listAll()).map((file) => file.key)).toEqual([
      "tenants/globex/a.txt",
    ]);

    const handle = acme.disk().file("b.txt");
    await handle.put("b");
    expect(await globex.exists("b.txt")).toBe(false);
    await expect((await acme.get("b.txt")).text()).resolves.toBe("b");
  });

  test("dispose fails closed and is idempotent", async () => {
    const store = createStorage(memoryConfig);
    const disk = store.disk();
    expect(disk.name).toBe("memory");
    store.dispose();
    store.dispose();
    expect(() => store.disk()).toThrow(StorageError);
    expect(() => {
      void store.put("a.txt", "x");
    }).toThrow(StorageError);
    expect(() => store.withTenant("acme")).toThrow(StorageError);
    expect(() => store.recording()).toThrow(StorageError);
  });

  test("unsafe input keys are rejected", () => {
    const disk = new Disk(
      "memory",
      { driver: "memory" },
      undefined,
      undefined,
      { record: false }
    );
    for (const key of [
      "../escape.txt",
      "a/../b.txt",
      "a\\b.txt",
      "s3://bucket/a.txt",
      "http://evil.test/a",
    ]) {
      expect(() => disk.qualify(key)).toThrow(StorageError);
    }
    expect(() => scopeKey("", "../escape.txt")).toThrow(StorageError);
    expect(() => scopeKey("s3://bucket", "a.txt")).toThrow(StorageError);
    expect(() => scopeKey("tenants/acme", "a/./b.txt")).toThrow(StorageError);
  });

  test("unsafe returned keys are rejected on reads, lists and clear", async () => {
    for (const bad of ["../bad.txt", "s3://bucket/bad.txt", "a\\bad.txt"]) {
      const disk = new Disk(
        "memory",
        { driver: "memory" },
        undefined,
        adapterReturning(bad),
        { record: false }
      );
      await expect(disk.put("a.txt", "x")).rejects.toThrow(StorageError);
      await expect(disk.get("a.txt")).rejects.toThrow(StorageError);
      await expect(disk.head("a.txt")).rejects.toThrow(StorageError);
      await expect(disk.list()).rejects.toThrow(StorageError);
      await expect(disk.listAll()).rejects.toThrow(StorageError);
      await expect(disk.search("a")).rejects.toThrow(StorageError);
      await expect(disk.clear()).rejects.toThrow(StorageError);
    }
  });

  test("withTenant rejects scheme-bearing and unsafe tenant ids", () => {
    const store = createStorage(memoryConfig);
    expect(() => store.withTenant("s3://bucket")).toThrow(StorageError);
    expect(() => store.withTenant("..")).toThrow(StorageError);
    expect(() => store.withTenant("")).toThrow(StorageError);
  });
});
