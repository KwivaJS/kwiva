import { describe, expect, test } from "bun:test";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import {
  defineApp,
  derivePageRoute,
  discoverKind,
  discoverUnits,
} from "../index";
import { assembleGlobal } from "./assemble-global";

describe("defineApp", () => {
  test("returns an AppDefinition record (not a server)", () => {
    const app = defineApp({ name: "kwiva-app" });
    expect(app.name).toBe("kwiva-app");
    expect(app).toEqual({ name: "kwiva-app" });
  });

  test("carries additive arrays through", () => {
    const app = defineApp({ name: "app", pages: [{ path: "/out-of-tree" }] });
    expect(app.pages).toEqual([{ path: "/out-of-tree" }]);
  });
});

describe("derivePageRoute (ADR-0014)", () => {
  const cases: Array<[string, string]> = [
    ["index.tsx", "/"],
    ["posts/index.tsx", "/posts"],
    ["posts/show.tsx", "/posts/show"],
    ["posts/$id.tsx", "/posts/:id"],
    ["files/$.tsx", "/files/*"],
    ["admin/$.tsx", "/admin/*"],
    ["posts/$id/comments.tsx", "/posts/:id/comments"],
    ["posts/index.ts", "/posts"],
    ["settings/profile.tsx", "/settings/profile"],
  ];
  for (const [file, route] of cases) {
    test(`${file} → ${route}`, () => {
      expect(derivePageRoute(file)).toBe(route);
    });
  }

  test("a lone index maps to the root", () => {
    expect(derivePageRoute("index.tsx")).toBe("/");
  });
});

describe("assembleGlobal generated pages", () => {
  test("discovers src/.kwiva/pages in addition to src/ui/pages", async () => {
    const root = mkdtempSync(join(tmpdir(), "kwiva-generated-pages-"));
    try {
      const appDir = join(root, "src", "ui", "pages");
      mkdirSync(appDir, { recursive: true });
      writeFileSync(join(appDir, "index.ts"), "export const HomePage = {};\n");
      const generated = join(root, "src", ".kwiva", "pages", "panel");
      mkdirSync(generated, { recursive: true });
      writeFileSync(
        join(generated, "index.ts"),
        "export const PanelIndexPage = {};\n"
      );
      const registry = await assembleGlobal({ name: "test" } as never, root);
      expect(registry.pages.map((unit) => unit.route).sort()).toEqual([
        "/",
        "/panel",
      ]);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});

describe("discoverUnits pages", () => {
  test("recurses into nested page folders; other kinds stay flat", async () => {
    const root = mkdtempSync(join(tmpdir(), "kwiva-discover-"));
    try {
      const pagesDir = join(root, "src", "ui", "pages", "posts");
      mkdirSync(pagesDir, { recursive: true });
      writeFileSync(
        join(pagesDir, "index.ts"),
        "export const PostsIndexPage = {};\n"
      );
      writeFileSync(
        join(pagesDir, "$id.ts"),
        "export const PostShowPage = {};\n"
      );
      // A helper nested under a flat kind is NOT a unit.
      const modelsDir = join(root, "src", "app", "models", "helpers");
      mkdirSync(modelsDir, { recursive: true });
      writeFileSync(join(modelsDir, "util.ts"), "export const util = {};\n");
      const registry = await discoverUnits(root);
      const routes = registry.pages.map((unit) => unit.route).sort();
      expect(routes).toEqual(["/posts", "/posts/:id"]);
      expect(registry.models).toEqual([]);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});

describe("discoverUnits listeners", () => {
  test("discovers src/app/listeners by const name", async () => {
    const root = mkdtempSync(join(tmpdir(), "kwiva-listener-discover-"));
    try {
      const listenersDir = join(root, "src", "app", "listeners");
      mkdirSync(listenersDir, { recursive: true });
      writeFileSync(
        join(listenersDir, "notify-team-listener.ts"),
        "export const NotifyTeamListener = { kind: 'listener' };\n"
      );
      const units = await discoverKind(root, "listeners");
      expect(units.map((unit) => unit.name)).toEqual(["NotifyTeamListener"]);
      expect(units[0]?.source).toContain("src/app/listeners");
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});

describe("discoverUnits model binding", () => {
  test("binds a discovered model class to its exported const name", async () => {
    const root = mkdtempSync(join(tmpdir(), "kwiva-model-bind-"));
    const boundNames: string[] = [];
    (globalThis as Record<string, unknown>)["__kwivaTestBoundNames"] =
      boundNames;
    try {
      const modelsDir = join(root, "src", "app", "models");
      mkdirSync(modelsDir, { recursive: true });
      writeFileSync(
        join(modelsDir, "widget.ts"),
        [
          "class WidgetModel {",
          "  static bindName(name: string) {",
          "    (globalThis as any).__kwivaTestBoundNames.push(name);",
          "  }",
          "}",
          "export const Widget = WidgetModel;",
          "",
        ].join("\n")
      );
      const units = await discoverKind(root, "models");
      expect(units.map((unit) => unit.name)).toEqual(["Widget"]);
      expect(boundNames).toEqual(["Widget"]);
    } finally {
      delete (globalThis as Record<string, unknown>)["__kwivaTestBoundNames"];
      rmSync(root, { recursive: true, force: true });
    }
  });
});
