// Asset manifest loading and public URL mapping for the served client bundle.

import { describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { loadClientAssetManifest, readClientAssetManifest } from "./assets";

describe("loadClientAssetManifest", () => {
  test("returns undefined when no bundle was built", async () => {
    const dir = mkdtempSync(join(tmpdir(), "kwiva-no-assets-"));
    try {
      expect(await loadClientAssetManifest(dir)).toBeUndefined();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test("maps emitted paths to the public asset prefix", async () => {
    const dir = mkdtempSync(join(tmpdir(), "kwiva-assets-"));
    try {
      await Bun.write(
        join(dir, "asset-manifest.gen.json"),
        JSON.stringify({
          entry: "client",
          files: {
            client: "client.js",
            "client.js": "client.js",
            "chunk:index": "chunks/index-a1b2c3.js",
            external: "https://cdn.example.com/app.js",
          },
          css: ["client.css"],
        })
      );
      expect(await loadClientAssetManifest(dir)).toEqual({
        entry: "client",
        files: {
          client: "/__kwiva/assets/client.js",
          "client.js": "/__kwiva/assets/client.js",
          "chunk:index": "/__kwiva/assets/chunks/index-a1b2c3.js",
          external: "https://cdn.example.com/app.js",
        },
        css: ["/__kwiva/assets/client.css"],
      });
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("readClientAssetManifest", () => {
  test("keeps the dev fallback before the first build", async () => {
    const dir = mkdtempSync(join(tmpdir(), "kwiva-fallback-"));
    try {
      expect(await readClientAssetManifest(dir)).toEqual({
        entry: "client",
        files: {
          client: "/__kwiva/assets/client.js",
          "client.js": "/__kwiva/assets/client.js",
        },
      });
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
