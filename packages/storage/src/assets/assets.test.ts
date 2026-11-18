import { describe, expect, test } from "bun:test";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { assetUrl, clearAssetManifestCache } from "./assets";

function manifestPath(contents: string): string {
  const dir = mkdtempSync(join(tmpdir(), "kwiva-assets-"));
  const path = join(dir, "manifest.json");
  writeFileSync(path, contents, "utf8");
  clearAssetManifestCache();
  return path;
}

describe("assetUrl", () => {
  test("identity when no manifest exists", () => {
    const path = manifestPath("{}");
    expect(assetUrl("app.js", { manifestPath: path })).toBe("/app.js");
    expect(
      assetUrl("/css/site.css", { manifestPath: path, baseUrl: "/static" })
    ).toBe("/static/css/site.css");
  });

  test("resolves hashed names from the manifest", () => {
    const path = manifestPath(
      JSON.stringify({
        "app.js": "/assets/app.a1b2.js",
        "css/site.css": "assets/site.ff.css",
      })
    );
    expect(assetUrl("app.js", { manifestPath: path })).toBe(
      "/assets/app.a1b2.js"
    );
    expect(
      assetUrl("/css/site.css", {
        manifestPath: path,
        baseUrl: "https://cdn.test",
      })
    ).toBe("https://cdn.test/assets/site.ff.css");
  });

  test("falls back to identity for unlisted keys and invalid JSON", () => {
    const valid = manifestPath("{}");
    expect(assetUrl("missing.js", { manifestPath: valid })).toBe("/missing.js");
    const broken = manifestPath("not json");
    expect(assetUrl("app.js", { manifestPath: broken })).toBe("/app.js");
  });
});
