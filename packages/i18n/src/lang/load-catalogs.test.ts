import { afterEach, describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

import { flattenCatalog } from "./catalog";
import { loadCatalogs } from "./load-catalogs";

const roots: string[] = [];

function tempRoot(): string {
  const root = mkdtempSync(join(tmpdir(), "kwiva-i18n-"));
  roots.push(root);
  return root;
}

function write(root: string, relative: string, source: string): void {
  const file = join(root, relative);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, source);
}

afterEach(() => {
  for (const root of roots.splice(0))
    rmSync(root, { recursive: true, force: true });
});

describe("flattenCatalog", () => {
  test("flattens nested records and keeps plural forms", () => {
    expect(
      flattenCatalog({
        messages: {
          welcome: "Hello :name",
          apples: { one: "One apple", other: ":count apples" },
        },
        plain: "value",
      })
    ).toEqual({
      "messages.welcome": "Hello :name",
      "messages.apples": { one: "One apple", other: ":count apples" },
      plain: "value",
    });
  });

  test("only treats CLDR-keyed records with other as plural forms", () => {
    expect(
      flattenCatalog({ other: { title: "Nested" }, mixed: { one: "One" } })
    ).toEqual({
      "other.title": "Nested",
      "mixed.one": "One",
    });
  });
});

describe("loadCatalogs", () => {
  test("loads, flattens and merges namespace files", async () => {
    const root = tempRoot();
    write(
      root,
      "src/lang/en/messages.ts",
      `export default { messages: { welcome: "Hello :name", apples: { one: "One apple", other: ":count apples" } } };\n`
    );
    write(
      root,
      "src/lang/en/admin.ts",
      `export default { admin: { title: "Admin" } };\n`
    );
    write(
      root,
      "src/lang/ru/messages.ts",
      `export default { messages: { welcome: "Privet :name" } };\n`
    );

    const catalogs = await loadCatalogs(root);

    expect(Object.keys(catalogs).sort()).toEqual(["en", "ru"]);
    expect(catalogs["en"]?.["messages.welcome"]).toBe("Hello :name");
    expect(catalogs["en"]?.["messages.apples"]).toEqual({
      one: "One apple",
      other: ":count apples",
    });
    expect(catalogs["en"]?.["admin.title"]).toBe("Admin");
    expect(catalogs["ru"]?.["messages.welcome"]).toBe("Privet :name");
  });

  test("a missing catalog folder yields empty catalogs", async () => {
    const root = tempRoot();
    expect(await loadCatalogs(root)).toEqual({});
  });

  test("honors a custom directory and locale filter", async () => {
    const root = tempRoot();
    write(root, "lang/en/a.ts", `export default { a: "A" };\n`);
    write(root, "lang/fr/a.ts", `export default { a: "A fr" };\n`);
    write(root, "lang/pt_br/a.ts", `export default { a: "A pt" };\n`);

    const catalogs = await loadCatalogs(root, {
      catalogs: "lang",
      locales: ["fr", "pt-br"],
    });

    expect(Object.keys(catalogs).sort()).toEqual(["fr", "pt-BR"]);
    expect(catalogs["fr"]?.["a"]).toBe("A fr");
    expect(catalogs["pt-BR"]?.["a"]).toBe("A pt");
  });

  test("ignores test and private files", async () => {
    const root = tempRoot();
    write(root, "src/lang/en/main.ts", `export default { main: "Main" };\n`);
    write(
      root,
      "src/lang/en/main.test.ts",
      `export default { test: "Test" };\n`
    );
    write(
      root,
      "src/lang/en/_draft.ts",
      `export default { draft: "Draft" };\n`
    );

    const catalogs = await loadCatalogs(root);

    expect(catalogs["en"]).toEqual({ main: "Main" });
  });

  test("rejects a catalog without an object default export", async () => {
    const root = tempRoot();
    write(root, "src/lang/en/bad.ts", `export const value = 1;\n`);
    await expect(loadCatalogs(root)).rejects.toThrow(
      /must default-export an object/
    );
  });
});
