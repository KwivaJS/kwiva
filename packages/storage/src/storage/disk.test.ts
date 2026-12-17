import { describe, expect, test } from "bun:test";
import { runWithTenant, tenantKeyToken } from "@kwivajs/core";

import type { SearchParams, StorageAdapter } from "./contracts";
import { Disk } from "./disk";
import { StorageError } from "./errors";

function cappedAdapter(): StorageAdapter {
  return {
    name: "s3",
    capabilities: {
      publicUrl: false,
      signedUrl: { supported: true, maxExpiresIn: 604800 },
      signedUpload: {
        supported: true,
        maxSize: true,
        contentType: true,
        maxExpiresIn: 604800,
      },
    },
    upload: async (key) => ({ key, size: 0, contentType: "text/plain" }),
    download: async () => {
      throw new Error("unused");
    },
    head: async (key) => ({ key, size: 0, contentType: "text/plain" }),
    exists: async () => false,
    delete: async () => undefined,
    copy: async () => undefined,
    move: async () => undefined,
    list: async () => ({ items: [] }),
    listAll: async () => [],
    search: async () => [],
    url: async () => "https://example.test/object",
    signedUrl: async (key, opts) =>
      `https://example.test/${key}?expires=${opts.expiresIn}`,
    signedUploadUrl: async () => ({
      method: "PUT",
      url: "https://example.test/upload",
    }),
  };
}

describe("Disk", () => {
  test("tenant scope prefixes keys and isolates tenants", async () => {
    const disk = new Disk(
      "memory",
      { driver: "memory" },
      { scoped: true, prefix: "" },
      undefined,
      { record: true }
    );
    await runWithTenant({ tenantId: "acme" }, () => disk.put("a.txt", "acme"));
    await runWithTenant({ tenantId: "globex" }, async () => {
      expect(await disk.exists("a.txt")).toBe(false);
      await disk.put("a.txt", "globex");
    });
    await runWithTenant({ tenantId: "acme" }, async () => {
      expect((await disk.get("a.txt")).text()).resolves.toBe("acme");
      expect(disk.calls().some((call) => call.key === "acme/a.txt")).toBe(true);
    });
  });

  test("tenant prefix namespace is applied before the tenant id", async () => {
    const disk = new Disk(
      "memory",
      { driver: "memory" },
      { scoped: true, prefix: "tenants" },
      undefined,
      { record: true }
    );
    await runWithTenant({ tenantId: "acme" }, () => disk.put("a.txt", "x"));
    expect(disk.calls().some((call) => call.key === "tenants/acme/a.txt")).toBe(
      true
    );
  });

  test("list and search always carry the tenant root", async () => {
    let listPrefix: string | undefined;
    let searchPrefix: string | undefined;
    const adapter: StorageAdapter = {
      ...cappedAdapter(),
      list: async (opts) => {
        listPrefix = opts?.prefix;
        return { items: [] };
      },
      search: async (_pattern: string, opts?: SearchParams) => {
        searchPrefix = opts?.prefix;
        return [];
      },
    };
    const disk = new Disk(
      "memory",
      { driver: "memory" },
      { scoped: true, prefix: "tenants" },
      adapter
    );
    await runWithTenant({ tenantId: "acme" }, async () => {
      await disk.list();
      await disk.search("a");
    });
    expect(listPrefix).toBe("tenants/acme");
    expect(searchPrefix).toBe("tenants/acme");
  });

  test("tenant ids with path separators stay one path segment", async () => {
    const disk = new Disk(
      "memory",
      { driver: "memory" },
      { scoped: true, prefix: "tenants" },
      undefined,
      { record: true }
    );
    const tenantId = "acme/../globex";
    await runWithTenant({ tenantId }, () => disk.put("a.txt", "x"));
    expect(disk.calls().at(-1)?.key).toBe(
      `tenants/${tenantKeyToken(tenantId)}/a.txt`
    );
    expect(disk.calls().at(-1)?.key).not.toContain("/../");
  });

  test("clear() only removes the current tenant's objects", async () => {
    const disk = new Disk(
      "memory",
      { driver: "memory" },
      { scoped: true, prefix: "tenants" }
    );
    await runWithTenant({ tenantId: "acme" }, () => disk.put("a.txt", "acme"));
    await runWithTenant({ tenantId: "globex" }, () =>
      disk.put("b.txt", "globex")
    );
    await runWithTenant({ tenantId: "acme" }, () => disk.clear());
    await runWithTenant({ tenantId: "acme" }, async () => {
      expect(await disk.exists("a.txt")).toBe(false);
    });
    await runWithTenant({ tenantId: "globex" }, async () => {
      expect(await disk.exists("b.txt")).toBe(true);
    });
  });

  test("scoped disk fails closed without a tenant", async () => {
    const disk = new Disk(
      "memory",
      { driver: "memory" },
      { scoped: true, prefix: "" }
    );
    try {
      await disk.put("a.txt", "x");
      throw new Error("expected rejection");
    } catch (error) {
      expect(error).toBeInstanceOf(StorageError);
      expect((error as StorageError).storageCode).toBe(
        "STORAGE_TENANT_REQUIRED"
      );
    }
  });

  test("signed URL expiresIn is validated against the 7-day cap", async () => {
    const disk = new Disk("s3", { driver: "s3" }, undefined, cappedAdapter());
    try {
      await disk.signedUrl("a.txt", { expiresIn: 604801 });
      throw new Error("expected rejection");
    } catch (error) {
      expect((error as StorageError).storageCode).toBe("STORAGE_INVALID");
    }
    await expect(disk.signedUrl("a.txt", { expiresIn: 604800 })).resolves.toBe(
      "https://example.test/a.txt?expires=604800"
    );
    try {
      await disk.signedUploadUrl("a.txt", { expiresIn: 604801 });
      throw new Error("expected rejection");
    } catch (error) {
      expect((error as StorageError).storageCode).toBe("STORAGE_INVALID");
    }
  });

  test("publicUrl disk builds a URL and never signs", async () => {
    const disk = new Disk("public", {
      driver: "local",
      root: "./storage/app",
      publicUrl: "https://cdn.example.test/assets/",
    });
    await expect(disk.url("a b.txt")).resolves.toBe(
      "https://cdn.example.test/assets/a%20b.txt"
    );
    try {
      await disk.signedUrl("a.txt", { expiresIn: 60 });
      throw new Error("expected rejection");
    } catch (error) {
      expect((error as StorageError).storageCode).toBe("STORAGE_INVALID");
    }
  });

  test("path-traversal keys fail closed", () => {
    const disk = new Disk("memory", { driver: "memory" });
    for (const key of ["../escape.txt", "a/../b.txt", "a\\b.txt"]) {
      expect(() => disk.qualify(key)).toThrow(StorageError);
    }
  });

  test("file(key) handle delegates to the disk", async () => {
    const disk = new Disk("memory", { driver: "memory" });
    const handle = disk.file("notes.txt");
    await handle.put("note");
    expect(await handle.exists()).toBe(true);
    expect((await handle.get()).text()).resolves.toBe("note");
    await handle.delete();
    expect(await handle.exists()).toBe(false);
  });
});
