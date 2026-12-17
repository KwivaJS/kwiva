// Module provider boundaries: assembleModules turns a module's declared
// providers/exports into a ProviderModule the graph can enforce.

import { describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { assembleModules } from "../assemble-modules";
import { defineProvider } from "../providers/define-provider";
import { defineModule } from "./define-module";

function makeRoot(): string {
  return mkdtempSync(join(tmpdir(), "kwiva-provider-modules-"));
}

describe("assembleModules provider boundaries", () => {
  test("a module yields a provider module with providers and exports", async () => {
    const root = makeRoot();
    try {
      const Db = defineProvider({ name: "Db", use: () => ({}) });
      const Internal = defineProvider({ name: "Internal", use: () => ({}) });
      const BlogModule = defineModule({
        providers: [Db, Internal],
        exports: [Db],
      });

      const assembly = await assembleModules(
        { name: "app", modules: [BlogModule] },
        root
      );

      expect(assembly.providerModules).toEqual([
        { name: "additive:0", providers: [Db, Internal], exports: [Db] },
      ]);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  test("modules without providers add no boundary", async () => {
    const root = makeRoot();
    try {
      const assembly = await assembleModules(
        { name: "app", modules: [defineModule({ prefix: "/blog" })] },
        root
      );
      expect(assembly.providerModules).toEqual([]);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  test("an export must be one of the module's own providers", async () => {
    const root = makeRoot();
    try {
      const Borrowed = defineProvider({ name: "Borrowed", use: () => ({}) });
      const LeakyModule = defineModule({ exports: [Borrowed] });

      await expect(
        assembleModules({ name: "app", modules: [LeakyModule] }, root)
      ).rejects.toThrow(/exports provider "Borrowed" it does not provide/);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});
