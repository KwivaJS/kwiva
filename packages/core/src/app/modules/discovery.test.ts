import { describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

import { DEFAULT_FOLDERS, type UnitKind } from "../discover";
import { discoverModules } from "./discover-modules";
import { discoverAppKind, discoverModuleUnits } from "./discover-module-units";
import { moduleFolderFor } from "./folders";

function makeRoot(): string {
  return mkdtempSync(join(tmpdir(), "kwiva-modules-"));
}

function write(root: string, relative: string, content: string): void {
  const path = join(root, relative);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, content);
}

function moduleFile(prefix?: string, enabled?: boolean): string {
  const fields = [
    'kind: "module" as const',
    prefix === undefined ? "" : `prefix: ${JSON.stringify(prefix)}`,
    enabled === undefined ? "" : `enabled: ${String(enabled)}`,
  ].filter(Boolean);
  return `export const BlogModule = { ${fields.join(", ")} };\n`;
}

describe("moduleFolderFor", () => {
  test("mirrors every unit kind from the single folder table", () => {
    for (const kind of Object.keys(DEFAULT_FOLDERS) as UnitKind[]) {
      const global = DEFAULT_FOLDERS[kind];
      const mirror = moduleFolderFor(kind);
      expect(global.endsWith(mirror)).toBe(true);
      expect(mirror.startsWith("src/")).toBe(false);
    }
    expect(moduleFolderFor("controllers")).toBe("http/controllers");
    expect(moduleFolderFor("pages")).toBe("ui/pages");
    expect(moduleFolderFor("workflows")).toBe("workflows");
  });
});

describe("discoverModules", () => {
  test("discovers module.ts and ignores folders without one", async () => {
    const root = makeRoot();
    try {
      write(root, "src/modules/blog/module.ts", moduleFile("/blog"));
      write(root, "src/modules/empty/README.md", "partial scaffold");
      const modules = await discoverModules(root);
      expect(modules.map((scope) => scope.name)).toEqual(["blog"]);
      expect(modules[0]?.identity).toBe("BlogModule");
      expect(modules[0]?.source).toBe("src/modules/blog/module.ts");
      expect(modules[0]?.definition.prefix).toBe("/blog");
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  test("skips disabled modules", async () => {
    const root = makeRoot();
    try {
      write(root, "src/modules/off/module.ts", moduleFile(undefined, false));
      expect(await discoverModules(root)).toEqual([]);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  test("rejects zero or multiple module exports", async () => {
    const root = makeRoot();
    try {
      write(root, "src/modules/none/module.ts", "export const Helper = {};\n");
      await expect(discoverModules(root)).rejects.toThrow(/exactly one/);

      write(
        root,
        "src/modules/two/module.ts",
        'export const AModule = { kind: "module" };\nexport const BModule = { kind: "module" };\n'
      );
      await expect(discoverModules(root)).rejects.toThrow(/exactly one/);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  test("rejects a *Module export that is not a module definition", async () => {
    const root = makeRoot();
    try {
      write(
        root,
        "src/modules/fake/module.ts",
        "export const FakeModule = {};\n"
      );
      await expect(discoverModules(root)).rejects.toThrow(
        /not a ModuleDefinition/
      );
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  test("rejects the same identity in two folders", async () => {
    const root = makeRoot();
    try {
      write(
        root,
        "src/modules/a/module.ts",
        'export const SharedModule = { kind: "module" };\n'
      );
      write(
        root,
        "src/modules/b/module.ts",
        'export const SharedModule = { kind: "module" };\n'
      );
      await expect(discoverModules(root)).rejects.toThrow(/declared twice/);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});

describe("discoverModuleUnits", () => {
  test("mirrors the app tree and attaches the module scope", async () => {
    const root = makeRoot();
    try {
      write(root, "src/modules/blog/module.ts", moduleFile("/blog"));
      write(
        root,
        "src/modules/blog/models/widget.ts",
        "export const Widget = { bindName() {} };\n"
      );
      write(
        root,
        "src/modules/blog/services/greeter.ts",
        "export const Greeter = { create: () => ({}) };\n"
      );
      write(
        root,
        "src/modules/blog/workflows/sync.ts",
        "export const SyncWorkflow = {};\n"
      );
      write(
        root,
        "src/modules/blog/ui/pages/posts/index.ts",
        'export const PostsPage = { kind: "page", render: () => "" };\n'
      );
      const [scope] = await discoverModules(root);
      const units = await discoverModuleUnits(root, scope!);
      expect(units.models.map((unit) => unit.name)).toEqual(["Widget"]);
      expect(units.services.map((unit) => unit.name)).toEqual(["Greeter"]);
      expect(units.workflows.map((unit) => unit.name)).toEqual([
        "SyncWorkflow",
      ]);
      expect(units.pages[0]?.route).toBe("/posts");
      expect(units.models[0]?.module?.name).toBe("blog");
      expect(units.models[0]?.source).toContain("src/modules/blog/models");
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  test("discoverAppKind merges global and module units", async () => {
    const root = makeRoot();
    try {
      write(root, "src/app/models/global.ts", "export const Global = {};\n");
      write(root, "src/modules/blog/module.ts", moduleFile("/blog"));
      write(
        root,
        "src/modules/blog/models/widget.ts",
        "export const Widget = {};\n"
      );
      const units = await discoverAppKind(root, "models");
      expect(units.map((unit) => unit.name).sort()).toEqual([
        "Global",
        "Widget",
      ]);
      expect(units.find((unit) => unit.name === "Widget")?.module?.name).toBe(
        "blog"
      );
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});
