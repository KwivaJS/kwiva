// Storage hardening: key guards on input and output, lazy adapters, close,
// and opt-in recording (Wave 3, Agent S3).

import { describe, expect, test } from "bun:test";
import { runWithTenant } from "@kwivajs/core";

import type { StorageAdapter } from "./contracts";
import { Disk } from "./disk";
import { StorageError } from "./errors";
import { FakeDisk } from "./fake";

function baseAdapter(): StorageAdapter {
  const meta = (key: string) => ({ key, size: 0, contentType: "text/plain" });
  return {
    name: "test",
    capabilities: {
      publicUrl: false,
      signedUrl: { supported: true },
      signedUpload: { supported: true, maxSize: true, contentType: true },
    },
    upload: async (key) => meta(key),
    download: async (key) => ({
      ...meta(key),
      name: key,
      type: "text/plain",
      arrayBuffer: async () => new ArrayBuffer(0),
      text: async () => "x",
      stream: () => new ReadableStream(),
      blob: async () => new Blob(),
    }),
    head: async (key) => meta(key),
    exists: async () => false,
    delete: async () => undefined,
    copy: async () => undefined,
    move: async () => undefined,
    list: async () => ({ items: [] }),
    listAll: async () => [],
    search: async () => [],
    url: async (key) => `https://example.test/${key}`,
    signedUrl: async (key) => `https://example.test/${key}?signed=1`,
    signedUploadUrl: async () => ({
      method: "PUT",
      url: "https://example.test/upload",
    }),
  };
}

function adapterReturning(key: string, prefixes?: string[]): StorageAdapter {
  const meta = { key, size: 0, contentType: "text/plain" };
  return {
    ...baseAdapter(),
    upload: async () => meta,
    download: async () => ({
      ...meta,
      name: key,
      type: "text/plain",
      arrayBuffer: async () => new ArrayBuffer(0),
      text: async () => "x",
      stream: () => new ReadableStream(),
      blob: async () => new Blob(),
    }),
    head: async () => meta,
    list: async () => ({
      items: [meta],
      ...(prefixes === undefined ? {} : { prefixes }),
    }),
    listAll: async () => [meta],
    search: async () => [meta],
  };
}

const UNSAFE_INPUTS: Array<[string, RegExp]> = [
  ["../escape.txt", /path-traversal/],
  ["a/../b.txt", /path-traversal/],
  ["/absolute.txt", /path-traversal/],
  ["a\\b.txt", /path-traversal/],
  ["s3://bucket/a.txt", /URL scheme/],
  ["a\0b.txt", /null byte/],
];

describe("storage hardening", () => {
  test("every verb rejects unsafe input keys", async () => {
    const disk = new Disk("memory", { driver: "memory" });
    for (const [key, pattern] of UNSAFE_INPUTS) {
      await expect(disk.put(key, "x")).rejects.toThrow(pattern);
      await expect(disk.get(key)).rejects.toThrow(pattern);
      await expect(disk.download(key)).rejects.toThrow(pattern);
      await expect(disk.head(key)).rejects.toThrow(pattern);
      await expect(disk.exists(key)).rejects.toThrow(pattern);
      await expect(disk.delete(key)).rejects.toThrow(pattern);
      await expect(disk.copy(key, "ok.txt")).rejects.toThrow(pattern);
      await expect(disk.copy("ok.txt", key)).rejects.toThrow(pattern);
      await expect(disk.move(key, "ok.txt")).rejects.toThrow(pattern);
      await expect(disk.move("ok.txt", key)).rejects.toThrow(pattern);
      await expect(disk.url(key)).rejects.toThrow(pattern);
      await expect(disk.signedUrl(key)).rejects.toThrow(pattern);
      await expect(
        disk.signedUploadUrl(key, { expiresIn: 60 })
      ).rejects.toThrow(pattern);
      await expect(disk.list({ prefix: key })).rejects.toThrow(pattern);
      await expect(disk.listAll({ prefix: key })).rejects.toThrow(pattern);
      await expect(disk.search("a", { prefix: key })).rejects.toThrow(pattern);
      expect(() => disk.file(key)).toThrow(pattern);
    }
  });

  test("unsafe keys returned by the adapter are rejected", async () => {
    for (const bad of ["../bad.txt", "s3://bucket/bad.txt", "a\\bad.txt"]) {
      const disk = new Disk(
        "memory",
        { driver: "memory" },
        undefined,
        adapterReturning(bad)
      );
      await expect(disk.put("a.txt", "x")).rejects.toThrow(StorageError);
      await expect(disk.get("a.txt")).rejects.toThrow(StorageError);
      await expect(disk.download("a.txt")).rejects.toThrow(StorageError);
      await expect(disk.head("a.txt")).rejects.toThrow(StorageError);
      await expect(disk.list()).rejects.toThrow(StorageError);
      await expect(disk.listAll()).rejects.toThrow(StorageError);
      await expect(disk.search("a")).rejects.toThrow(StorageError);
    }
  });

  test("returned keys outside the tenant root are rejected", async () => {
    for (const key of ["tenants/globex/a.txt", "other/acme/a.txt", "a.txt"]) {
      const disk = new Disk(
        "memory",
        { driver: "memory" },
        { scoped: true, prefix: "tenants" },
        adapterReturning(key)
      );
      await runWithTenant({ tenantId: "acme" }, async () => {
        await expect(disk.put("a.txt", "x")).rejects.toThrow(StorageError);
        await expect(disk.get("a.txt")).rejects.toThrow(StorageError);
        await expect(disk.head("a.txt")).rejects.toThrow(StorageError);
        await expect(disk.list()).rejects.toThrow(StorageError);
        await expect(disk.listAll()).rejects.toThrow(StorageError);
        await expect(disk.search("a")).rejects.toThrow(StorageError);
      });
    }
  });

  test("returned list prefixes outside the tenant root are rejected", async () => {
    const disk = new Disk(
      "memory",
      { driver: "memory" },
      { scoped: true, prefix: "tenants" },
      adapterReturning("tenants/acme/a.txt", ["tenants/globex/dir/"])
    );
    await runWithTenant({ tenantId: "acme" }, async () => {
      await expect(disk.list()).rejects.toThrow(StorageError);
    });
  });

  test("an adapter is created on first use, cached, and closed once", async () => {
    let created = 0;
    let closed = 0;
    const adapter: StorageAdapter = {
      ...baseAdapter(),
      close: () => {
        closed += 1;
      },
    };
    const disk = new Disk("lazy", { driver: "memory" }, undefined, () => {
      created += 1;
      return Promise.resolve(adapter);
    });

    expect(created).toBe(0);
    await disk.exists("a.txt");
    await disk.exists("b.txt");
    expect(created).toBe(1);

    await disk.close();
    expect(closed).toBe(1);
    await disk.close();
    expect(closed).toBe(1);
    await expect(disk.exists("c.txt")).rejects.toThrow(StorageError);
  });

  test("closing an unused disk never creates its adapter", async () => {
    let created = 0;
    const disk = new Disk("lazy", { driver: "memory" }, undefined, () => {
      created += 1;
      return Promise.resolve(baseAdapter());
    });
    await disk.close();
    expect(created).toBe(0);
  });

  test("recording is off by default and opt-in per disk", async () => {
    const quiet = new Disk("memory", { driver: "memory" });
    await quiet.put("a.txt", "x");
    expect(quiet.calls()).toEqual([]);

    const loud = new Disk(
      "memory",
      { driver: "memory" },
      undefined,
      undefined,
      { record: true }
    );
    await loud.put("a.txt", "x");
    expect(loud.calls().map((call) => call.method)).toEqual(["put"]);
    loud.clearCalls();
    expect(loud.calls()).toEqual([]);
  });

  test("the fake records calls and can be reset", async () => {
    const fake = new FakeDisk();
    await fake.put("a.txt", "x");
    await fake.get("a.txt");
    expect(fake.calls().map((call) => call.method)).toEqual(["put", "get"]);
    fake.clearCalls();
    expect(fake.calls()).toEqual([]);
  });
});
