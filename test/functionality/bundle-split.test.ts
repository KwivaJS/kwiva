// V4 route-level code splitting gate.
//
// Builds a small fixture app and verifies that the browser entry contains no
// page body, every lazy page module becomes its own emitted chunk, and no
// server-only specifier leaks into client output. The fixture is copied into
// a temp dir under the workspace so `@kwiva/*` resolves exactly as it does
// for a real app.

import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { describe, expect, test } from "bun:test";

import { buildClientBundle } from "../../packages/cli/src/server/build";
import {
  bunJoinPath,
  bunWalkFiles,
  bunResolvePath,
} from "../../packages/core/src/index";

const ROOT = bunResolvePath(import.meta.dir, "../..");
const FIXTURE = bunJoinPath(ROOT, "packages/cli/test-fixtures/demo-app");

async function copyFixture(from: string, to: string): Promise<void> {
  for (const relative of await bunWalkFiles(from)) {
    const data = await Bun.file(bunJoinPath(from, relative)).arrayBuffer();
    await Bun.write(bunJoinPath(to, relative), data);
  }
}

interface FixtureBuild {
  readonly root: string;
  readonly outDir: string;
  readonly entry: string;
  readonly routes: string;
  readonly outputs: string[];
  readonly chunks: string[];
}

async function buildFixture(): Promise<FixtureBuild> {
  const parent = bunResolvePath(FIXTURE, "..");
  const root = mkdtempSync(join(parent, "tmp-bundle-split-"))
    .split("\\")
    .join("/");
  await copyFixture(bunJoinPath(FIXTURE, "src"), bunJoinPath(root, "src"));
  const outDir = bunJoinPath(root, "dist");
  const built = await buildClientBundle(root, { outDir });
  const outputs = await bunWalkFiles(outDir);
  return {
    root,
    outDir,
    entry: await Bun.file(built.entryFile).text(),
    routes: await Bun.file(
      bunJoinPath(root, "src", ".kwiva", "routes.gen.ts")
    ).text(),
    outputs,
    chunks: outputs.filter((file) => /^chunks\/.*\.js$/.test(file)),
  };
}

async function readOutput(outDir: string, relative: string): Promise<string> {
  return Bun.file(bunJoinPath(outDir, relative)).text();
}

describe("bundle splitting", () => {
  test("entry is lazy and carries the generated tree", async () => {
    const fixture = await buildFixture();
    try {
      expect(fixture.entry).not.toContain("import * as __page");
      expect(fixture.entry).not.toContain("import * as __layout");
      expect(fixture.entry).toContain('from "./routes.gen"');
      expect(fixture.entry).toContain("pageModules[pageId]");
      expect(fixture.entry).toContain("layoutModules[entry.node.id]");
      expect(fixture.entry).toContain("matchRoute(routeTree");
      expect(fixture.entry).toContain("tree: routeTree");
      expect(fixture.routes).toContain("() => import(");
      expect(fixture.routes).toContain('declare module "@kwiva/ui"');
      expect(fixture.routes).toContain("interface RegisteredPages");
      expect(fixture.routes).toContain(
        '"/posts/:id": { params: { readonly id: string } }'
      );
      const types = await Bun.file(
        bunJoinPath(fixture.root, "src", ".kwiva", "types", "route-tree.gen.ts")
      ).text();
      expect(types).toContain('declare module "@kwiva/client"');
    } finally {
      rmSync(fixture.root, { recursive: true, force: true });
    }
  });

  test("each dynamic page lands in its own chunk, never the entry", async () => {
    const fixture = await buildFixture();
    try {
      const loaders = [...fixture.routes.matchAll(/\(\)\s*=>\s*import\(/g)];
      expect(loaders.length).toBeGreaterThanOrEqual(4); // 2 pages + 2 layouts
      expect(fixture.chunks.length).toBeGreaterThanOrEqual(2);

      const bodies = await Promise.all(
        fixture.chunks.map(async (chunk) => ({
          chunk,
          source: await readOutput(fixture.outDir, chunk),
        }))
      );
      const entryBody = await readOutput(fixture.outDir, "client.js");
      expect(entryBody).not.toContain('title: "Posts"');
      expect(
        bodies.some(({ source }) => source.includes('title: "Posts"'))
      ).toBe(true);
      expect(bodies.some(({ source }) => source.includes("post ${id}"))).toBe(
        true
      );
    } finally {
      rmSync(fixture.root, { recursive: true, force: true });
    }
  });

  test("no server specifier or Node builtin reaches the client", async () => {
    const fixture = await buildFixture();
    try {
      const scripts = fixture.outputs.filter((file) => file.endsWith(".js"));
      for (const script of scripts) {
        const source = await readOutput(fixture.outDir, script);
        const specifiers = [
          ...source.matchAll(/(?:from\s+|import\s*\()\s*["']([^"']+)["']/g),
        ].map((match) => match[1] ?? "");
        expect(
          specifiers.filter((value) =>
            /\.server(?:\/|$)|@kwiva\/ui\/server|^(?:node:)?(?:fs|path|url|os|crypto)$/.test(
              value
            )
          )
        ).toEqual([]);
      }
    } finally {
      rmSync(fixture.root, { recursive: true, force: true });
    }
  });

  test("manifest maps the entry and route chunks", async () => {
    const fixture = await buildFixture();
    try {
      const manifest = JSON.parse(
        await readOutput(fixture.outDir, "asset-manifest.gen.json")
      ) as { entry: string; files: Record<string, string> };
      expect(manifest.entry).toBe("client");
      expect(manifest.files["client.js"]).toBe("client.js");
      const chunkNames = Object.keys(manifest.files).filter((name) =>
        name.startsWith("chunk:")
      );
      expect(chunkNames.length).toBeGreaterThanOrEqual(2);
      for (const name of chunkNames) {
        expect(fixture.outputs).toContain(manifest.files[name]);
      }
    } finally {
      rmSync(fixture.root, { recursive: true, force: true });
    }
  });
});
