import { afterEach, describe, expect, test } from "bun:test";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { runWithTenant } from "@kwivajs/core";

import { StorageError } from "../storage/errors";
import { getStorage, initStorage, resetStorage } from "../storage/storage";
import { createStorage } from "../storage/value";
import {
  createServerAssets,
  serverAssetDiskName,
  withServerAssets,
} from "./server-assets";

const dirs: string[] = [];

function tempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), "kwiva-server-assets-"));
  dirs.push(dir);
  return dir;
}

afterEach(() => {
  for (const dir of dirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

describe("server assets", () => {
  test("defaults assets:server to assets/", () => {
    expect(createServerAssets()).toEqual({
      "assets:server": { driver: "local", root: "assets" },
    });
    expect(serverAssetDiskName("static")).toBe("assets:static");
    expect(() => serverAssetDiskName(" ")).toThrow(/non-empty/);
  });

  test("reads a file from a temp folder through storage.disk", async () => {
    const dir = tempDir();
    writeFileSync(join(dir, "welcome.txt"), "hello", "utf8");
    const storage = createStorage({
      disks: createServerAssets({ server: dir }),
    });
    const file = await storage.disk("assets:server").get("welcome.txt");
    expect(await file.text()).toBe("hello");
    await storage.dispose();
  });

  test("unknown asset name fails as an unknown disk", async () => {
    const storage = createStorage({ disks: createServerAssets() });
    expect(() => storage.disk("assets:missing")).toThrow(StorageError);
    expect(() => storage.disk("assets:missing")).toThrow(
      /unknown storage disk/
    );
    await storage.dispose();
  });

  test("assets are not tenant-prefixed unless tenancy is configured", async () => {
    const dir = tempDir();
    const plain = createStorage({ disks: createServerAssets({ server: dir }) });
    await plain.disk("assets:server").put("logo.svg", "<svg/>");
    expect(readFileSync(join(dir, "logo.svg"), "utf8")).toBe("<svg/>");
    await plain.dispose();

    const scoped = createStorage({
      disks: createServerAssets({ server: dir }),
      tenant: { scoped: true },
    });
    await runWithTenant({ tenantId: "acme" }, () =>
      scoped.disk("assets:server").put("logo.svg", "scoped")
    );
    expect(readFileSync(join(dir, "acme", "logo.svg"), "utf8")).toBe("scoped");
    await scoped.dispose();
  });

  test("withServerAssets folds assets into disks for initStorage", () => {
    const merged = withServerAssets({
      default: "local",
      disks: { local: { driver: "memory" } },
      serverAssets: { static: "./public" },
    });
    expect(merged.disks?.["assets:server"]).toEqual({
      driver: "local",
      root: "assets",
    });
    expect(merged.disks?.["assets:static"]).toEqual({
      driver: "local",
      root: "./public",
    });
    expect(merged.disks?.local).toEqual({ driver: "memory" });
    expect("serverAssets" in merged).toBe(false);
  });

  test("withServerAssets wires through initStorage", async () => {
    const dir = tempDir();
    writeFileSync(join(dir, "boot.json"), "{}", "utf8");
    try {
      initStorage(withServerAssets({ serverAssets: { server: dir } }));
      const file = await getStorage().disk("assets:server").get("boot.json");
      expect(await file.text()).toBe("{}");
    } finally {
      resetStorage();
    }
  });
});
