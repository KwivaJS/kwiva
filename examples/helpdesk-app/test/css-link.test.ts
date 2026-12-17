// Build + SSR wiring — a built stylesheet is recorded in the manifest and
// injected into the SSR document automatically (no pageHead.link, no static
// controller).

import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

import { buildCommand } from "@kwivajs/cli";
import type { AssetManifest } from "@kwivajs/ui";
import type { BootedRoot } from "@kwivajs/testing/boot";

import { bootServer } from "./harness";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const PREFIX = "/__kwiva/assets/";

let app: BootedRoot;
let cssUrl: string | undefined;

function withPrefix(value: string): string {
  return /^(https?:|\/)/i.test(value) ? value : `${PREFIX}${value}`;
}

beforeAll(async () => {
  await buildCommand(ROOT);
  const raw = (await readFile(
    new URL("../dist/client/asset-manifest.gen.json", import.meta.url),
    "utf8"
  )) as string;
  const manifest = JSON.parse(raw) as AssetManifest;
  const assets: AssetManifest = {
    ...(manifest.entry !== undefined ? { entry: manifest.entry } : {}),
    files: Object.fromEntries(
      Object.entries(manifest.files ?? {}).map(([k, v]) => [k, withPrefix(v)])
    ),
    css: (manifest.css ?? []).map(withPrefix),
  };
  cssUrl = assets.css?.[0];
  app = await bootServer({ assets });
}, 30_000);

afterAll(async () => {
  await app.shutdown();
});

describe("Tailwind build + SSR stylesheet link", () => {
  test("emits stylesheet and injects <link rel=stylesheet> into SSR", async () => {
    expect(cssUrl).toBeDefined();
    expect(cssUrl).toContain(".css");

    const response = await app.server.handle(
      new Request("http://localhost/login")
    );
    expect(response.status).toBe(200);
    const html = await response.text();
    expect(html).toContain(`<link rel="stylesheet" href="${cssUrl}">`);
    expect(html).not.toContain("pageHead.link");
  });
});
