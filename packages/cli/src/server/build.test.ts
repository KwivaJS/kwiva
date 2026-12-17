// Client bundle + dev server — against the fixture app.

import { describe, expect, test } from "bun:test";
import { existsSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { buildClientBundle, discoverPageFiles, emitClientEntry } from "./build";
import { isClientOnlyChange, isIgnorableChange } from "../commands";
import {
  bootDevServer,
  bumpGeneration,
  emitServeFile,
  readGeneration,
} from "./dev";

const here = dirname(fileURLToPath(import.meta.url));
const FIXTURE = join(here, "..", "..", "test-fixtures", "demo-app");

function cleanFixture(): void {
  rmSync(join(FIXTURE, "src", ".kwiva"), { recursive: true, force: true });
}

describe("emitClientEntry", () => {
  test("wires config, routes, pages, layouts", () => {
    const entry = emitClientEntry(
      [{ pattern: "/posts", importPath: "../src/ui/pages/posts/index" }],
      ["root.tsx"],
      "../config/client"
    );
    expect(entry).toContain('import clientConfig from "../config/client";');
    expect(entry).toContain("initClient({");
    expect(entry).toContain("hydrateApp({");
    expect(entry).toContain('pattern: "/posts"');
    expect(entry).toContain("root.tsx");
  });

  test("falls back to the dev origin without a client config", () => {
    const entry = emitClientEntry([], [], undefined);
    expect(entry).toContain("baseUrl: window.location.origin");
  });
});

describe("discoverPageFiles", () => {
  test("finds nested pages with patterns", async () => {
    expect(await discoverPageFiles(FIXTURE)).toEqual([
      { pattern: "/posts", importPath: "../ui/pages/posts/index" },
      { pattern: "/posts/:id", importPath: "../ui/pages/posts/$id" },
    ]);
  });
});

describe("buildClientBundle", () => {
  test("emits tree + entry + browser bundle", async () => {
    cleanFixture();
    try {
      const built = await buildClientBundle(FIXTURE);
      expect(built.tree.routes).toBe(3);
      expect(built.tree.pages).toBe(2);
      expect(existsSync(built.entryFile)).toBe(true);
      expect(existsSync(built.outFile)).toBe(true);
      expect(built.usedDefaultConfig).toBe(true);
      const { readFileSync, statSync } = await import("node:fs");
      expect(statSync(built.outFile).size).toBeGreaterThan(0);
      const bundle = readFileSync(built.outFile, "utf8");
      expect(bundle).toContain("hydrateApp");

      // Stylesheet entrypoint → emitted CSS recorded in the manifest.
      expect(built.assetManifest.css).toContain("client.css");
      expect(existsSync(join(dirname(built.outFile), "client.css"))).toBe(true);
    } finally {
      cleanFixture();
    }
  });

  test("imports the client config relative to the generated entry", async () => {
    const { mkdirSync, readFileSync, writeFileSync } = await import("node:fs");
    const { mkdtempSync } = await import("node:fs");
    // Inside the workspace so `@kwivajs/*` (and react) resolve like a real app.
    const root = mkdtempSync(join(dirname(FIXTURE), "tmp-client-config-"));
    mkdirSync(join(root, "src", "config"), { recursive: true });
    writeFileSync(
      join(root, "src", "config", "client.ts"),
      'export default { baseUrl: "http://localhost:3000" };\n'
    );
    try {
      const built = await buildClientBundle(root);
      expect(built.usedDefaultConfig).toBe(false);
      const entry = readFileSync(built.entryFile, "utf8");
      expect(entry).toContain('import clientConfig from "../config/client";');
      // The emitted specifier must resolve from `src/.kwiva/` to the config.
      expect(
        existsSync(join(dirname(built.entryFile), "..", "config", "client.ts"))
      ).toBe(true);
      expect(existsSync(built.outFile)).toBe(true);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});

describe("generation", () => {
  test("read/bump round-trips; missing reads 0", async () => {
    const { mkdtempSync } = await import("node:fs");
    const { tmpdir } = await import("node:os");
    const dir = mkdtempSync(join(tmpdir(), "kwiva-gen-"));
    try {
      expect(readGeneration(dir)).toBe(0);
      expect(bumpGeneration(dir)).toBe(1);
      expect(readGeneration(dir)).toBe(1);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test("emitServeFile boots by root + port argv", () => {
    const serve = emitServeFile();
    expect(serve).toContain("@kwivajs/cli");
    expect(serve).toContain("bootDevServer");
  });
});

describe("watch classification", () => {
  test("client-only vs server changes", () => {
    expect(isClientOnlyChange("src/ui/pages/posts/index.tsx")).toBe(true);
    expect(isClientOnlyChange("src/ui/layouts/root.tsx")).toBe(true);
    expect(isClientOnlyChange("src/config/client.ts")).toBe(true);
    expect(isClientOnlyChange("src/app/http/controllers/posts.ts")).toBe(false);
    expect(isClientOnlyChange("src/config/auth.ts")).toBe(false);
    expect(isClientOnlyChange("README.md")).toBe(false);
  });

  test("ignorable changes", () => {
    expect(isIgnorableChange("src/.kwiva/dist/client.js")).toBe(true);
    expect(isIgnorableChange("dist/client.js")).toBe(true);
    expect(isIgnorableChange("src/app/models/todo.ts")).toBe(false);
  });
});

describe("bootDevServer", () => {
  test("serves pages, JSON envelopes, client bundle, and reload", async () => {
    cleanFixture();
    const server = await bootDevServer(FIXTURE, { port: 0 });
    try {
      expect(server.appUnits.controllers).toBe(1);
      expect(server.appUnits.pages).toBe(2);
      const page = await fetch(`${server.url}/posts`);
      expect(page.status).toBe(200);
      expect(page.headers.get("content-type")).toContain("text/html");
      const html = await page.text();
      expect(html).toContain("<p>Posts</p>");
      expect(html).toContain('src="/__kwiva/assets/client.js"');
      expect(html).toContain(
        '<link rel="stylesheet" href="/__kwiva/assets/client.css">'
      );
      expect(html).toContain("/__kwiva/reload.js");

      const css = await fetch(`${server.url}/__kwiva/assets/client.css`);
      expect(css.status).toBe(200);
      expect(css.headers.get("content-type")).toContain("text/css");
      expect(await css.text()).toContain("color-scheme");

      const envelope = await fetch(`${server.url}/posts`, {
        headers: { accept: "application/json" },
      });
      expect(await envelope.json()).toMatchObject({
        component: "/posts",
        url: "/posts",
        props: { title: "Posts" },
      });

      const bundle = await fetch(`${server.url}/__kwiva/client.js`);
      expect(bundle.status).toBe(200);
      expect(bundle.headers.get("content-type")).toContain("javascript");

      const manifest = await fetch(
        `${server.url}/__kwiva/assets/asset-manifest.gen.json`
      );
      expect(manifest.status).toBe(200);
      expect(manifest.headers.get("cache-control")).toBe("no-cache");
      const listed = (await manifest.json()) as {
        files: Record<string, string>;
      };
      const chunkPath = Object.entries(listed.files).find(([name]) =>
        name.startsWith("chunk:")
      )?.[1];
      expect(chunkPath).toBeString();
      const chunk = await fetch(
        `${server.url}/__kwiva/assets/${String(chunkPath)}`
      );
      expect(chunk.status).toBe(200);
      expect(chunk.headers.get("cache-control")).toContain("immutable");
      const traversal = await fetch(
        `${server.url}/__kwiva/assets/%2e%2e%2f%2e%2e%2fpackage.json`
      );
      expect(traversal.status).toBe(404);

      const snippet = await fetch(`${server.url}/__kwiva/reload.js`);
      expect(await snippet.text()).toContain("EventSource");
    } finally {
      await server.close();
      cleanFixture();
    }
  }, 30_000);
});
