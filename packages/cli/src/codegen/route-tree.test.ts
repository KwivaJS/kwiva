// Route-tree codegen — collection + emission against the fixture app.

import { describe, expect, test } from "bun:test";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import {
  collectPages,
  collectRoutes,
  emitRouteTree,
  scanLayoutFiles,
  templateParams,
  writeRouteTree,
} from "./route-tree";

const here = dirname(fileURLToPath(import.meta.url));
const FIXTURE = join(here, "..", "..", "test-fixtures", "demo-app");

describe("templateParams", () => {
  test("extracts params and splats", () => {
    expect(templateParams("/posts/:id")).toEqual(["id"]);
    expect(templateParams("/posts")).toEqual([]);
    expect(templateParams("/files/*")).toEqual(["*"]);
    expect(templateParams("/")).toEqual([]);
  });
});

describe("collectRoutes", () => {
  test("binds ids and introspects schemas", async () => {
    const routes = await collectRoutes(FIXTURE);
    const ids = routes.map((route) => route.id).sort();
    expect(ids).toEqual([
      "PostsController.create",
      "PostsController.get",
      "PostsController.list",
    ]);
    const list = routes.find((route) => route.id === "PostsController.list");
    expect(list?.method).toBe("GET");
    expect(list?.path).toBe("/posts");
    expect(list?.output.ts).toContain("ReadonlyArray");
    expect(list?.input.query?.ts).toContain("page");
    const create = routes.find(
      (route) => route.id === "PostsController.create"
    );
    expect(create?.input.body?.ts).toContain("title");
    // Transform-tainted output degrades to unknown.
    expect(create?.output).toEqual({ ts: "unknown", pure: false });
    const get = routes.find((route) => route.id === "PostsController.get");
    expect(get?.params).toEqual(["id"]);
  });
});

describe("collectPages", () => {
  test("derives patterns from files", async () => {
    const pages = await collectPages(FIXTURE);
    expect(pages).toEqual([
      { pattern: "/posts", params: [] },
      { pattern: "/posts/:id", params: ["id"] },
    ]);
  });
});

describe("scanLayoutFiles", () => {
  test("lists layouts", () => {
    expect(scanLayoutFiles(FIXTURE)).toEqual(["admin.ts", "root.ts"]);
  });

  test("absent folder yields []", () => {
    const empty = mkdtempSync(join(tmpdir(), "kwiva-empty-"));
    try {
      expect(scanLayoutFiles(empty)).toEqual([]);
    } finally {
      rmSync(empty, { recursive: true, force: true });
    }
  });
});

describe("emitRouteTree", () => {
  test("renders the module with augmentation", async () => {
    const routes = await collectRoutes(FIXTURE);
    const pages = await collectPages(FIXTURE);
    const emitted = emitRouteTree(routes, pages, ["admin.ts", "root.ts"]);
    expect(emitted).toContain("export interface RouteTree");
    expect(emitted).toContain("export interface PageTree");
    expect(emitted).toContain("export const routePaths");
    expect(emitted).toContain("export const layoutFiles");
    expect(emitted).toContain('declare module "@kwivajs/client"');
    expect(emitted).toContain('"PostsController.get"');
    expect(emitted).toContain('"/posts/:id"');
  });
});

describe("writeRouteTree", () => {
  test("writes src/.kwiva/types/route-tree.gen.ts", async () => {
    const written = await writeRouteTree(FIXTURE);
    try {
      expect(written.routes).toBe(3);
      expect(written.pages).toBe(2);
      const emitted = readFileSync(written.file, "utf8");
      expect(emitted).toContain('"PostsController.list"');
      expect(emitted).toContain('"/posts"');
      expect(emitted).toContain('"/posts/:id"');
    } finally {
      rmSync(join(FIXTURE, "src", ".kwiva"), {
        recursive: true,
        force: true,
      });
    }
  });
});
