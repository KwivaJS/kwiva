// V1 route-tree codegen — emission against the demo fixture app.

import { describe, expect, test } from "bun:test";
import { cpSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { assembleApp } from "@kwivajs/core";
import {
  buildTree,
  pagesFromRegistry,
  type RouteDescriptor,
} from "@kwivajs/ui";

import { scanLayoutFiles } from "./route-tree";
import { emitRoutes, type RoutePage, writeRoutes } from "./routes";

const here = dirname(fileURLToPath(import.meta.url));
const FIXTURE = join(here, "..", "..", "test-fixtures", "demo-app");

/** Fixture pages with the app-relative sources `emitRoutes` needs. */
async function fixturePages(): Promise<RoutePage[]> {
  const registry = await assembleApp({ name: "routes-test" }, FIXTURE);
  const pages = pagesFromRegistry(
    registry.pages.map((unit) => ({
      name: unit.name,
      source: unit.source,
      unit: unit.unit,
      ...(unit.route !== undefined ? { route: unit.route } : {}),
    }))
  );
  return pages.map((page) => ({
    pattern: page.pattern,
    source: page.source,
  }));
}

/** Read the emitted descriptor literals back as runtime descriptors. */
function emittedDescriptors(source: string): RouteDescriptor[] {
  const start = source.indexOf("export const routeDescriptors = [");
  const end = source.indexOf("] as const;", start);
  const block = source.slice(start, end);
  const field = (text: string, name: string): string =>
    text.match(new RegExp(`${name}: "([^"]*)"`))?.[1] ?? "";
  return [...block.matchAll(/\{([\s\S]*?)\}/g)].map((match) => {
    const body = match[1] ?? "";
    return {
      id: field(body, "id"),
      kind: field(body, "kind") as RouteDescriptor["kind"],
      path: field(body, "path"),
      mode: field(body, "mode") as RouteDescriptor["mode"],
      source: field(body, "source"),
    };
  });
}

describe("emitRoutes (fixture)", () => {
  test("emits descriptors, ranked tree, lazy modules, and not-found", async () => {
    const emitted = emitRoutes(await fixturePages(), scanLayoutFiles(FIXTURE));
    expect(emitted).toContain('import { buildTree } from "@kwivajs/ui";');
    expect(emitted).toContain('declare module "@kwivajs/ui"');
    expect(emitted).toContain("interface RegisteredPages");
    expect(emitted).toContain('"/posts": { params: {} }');
    expect(emitted).toContain(
      '"/posts/:id": { params: { readonly id: string } }'
    );
    expect(emitted).toContain("export const routeDescriptors = [");
    expect(emitted).toContain(
      "export const routeTree = buildTree(routeDescriptors);"
    );
    expect(emitted).toContain('path: "/posts"');
    expect(emitted).toContain('path: "/posts/:id"');
    expect(emitted).toContain(
      '"posts/$id": () => import("../ui/pages/posts/$id")'
    );
    expect(emitted).toContain(
      '"layout:root": () => import("../ui/layouts/root")'
    );
    expect(emitted).toContain(
      '"layout:admin": () => import("../ui/layouts/admin")'
    );
    expect(emitted).toContain('path: "/"');
    expect(emitted).toContain('mode: "prefix"');
    expect(emitted).toContain('path: "/admin"');
    expect(emitted).toContain('kind: "notFound"');
    expect(emitted).toContain('path: "/404"');
    expect(emitted).toContain('source: "generated"');
  });
});

describe("emitRoutes (precedence and determinism)", () => {
  const pages: RoutePage[] = [
    { pattern: "/posts/:id", source: "src/ui/pages/posts/$id.ts" },
    { pattern: "/posts/new", source: "src/ui/pages/posts/new.ts" },
    { pattern: "/drafts", source: "<additive>" },
  ];
  const layouts = ["root.ts", "admin/users.ts"];

  test("shuffled inputs emit the same source", () => {
    const forward = emitRoutes(pages, layouts);
    expect(emitRoutes([...pages].reverse(), [...layouts].reverse())).toBe(
      forward
    );
    expect(forward).toContain('path: "/posts/new"');
    expect(forward).toContain('path: "/posts/:id"');
    expect(forward).toContain('"/drafts": { params: {} }');
    expect(forward).not.toContain('import("../ui/pages/additive:');
  });

  test("emitted descriptors rank static above dynamic", () => {
    const tree = buildTree(emittedDescriptors(emitRoutes(pages, layouts)));
    expect(tree.pageIds[0]).toBe("posts/new");
    expect(tree.nodes.find((node) => node.id === "notFound")?.path).toBe(
      "/404"
    );
  });
});

describe("writeRoutes", () => {
  test("writes src/.kwiva/routes.gen.ts", async () => {
    const root = mkdtempSync(
      join(here, "..", "..", "test-fixtures", "routes-")
    );
    try {
      cpSync(join(FIXTURE, "src"), join(root, "src"), { recursive: true });
      const written = await writeRoutes(root);
      expect(written.file).toContain("routes.gen.ts");
      expect(written.pages).toBe(2);
      expect(written.layouts).toBe(2);
      const source = readFileSync(written.file, "utf8");
      expect(source).toContain(
        '"posts/$id": () => import("../ui/pages/posts/$id")'
      );
      expect(source).toContain(
        '"layout:root": () => import("../ui/layouts/root")'
      );
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});
