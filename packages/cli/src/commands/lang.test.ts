// make:lang / lang:list (W1b i18n).

import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { langListCommand, makeLangCommand } from "./lang";

let root: string;

beforeAll(() => {
  root = mkdtempSync(join(tmpdir(), "kwiva-lang-"));
});

afterAll(() => {
  rmSync(root, { recursive: true, force: true });
});

describe("make:lang", () => {
  test("writes a starter catalog and refuses to overwrite", async () => {
    expect(await makeLangCommand(root, "en")).toBe("src/lang/en/messages.ts");
    await expect(makeLangCommand(root, "en")).rejects.toThrow("already exists");
  });

  test("--force overwrites and tags are validated", async () => {
    await expect(makeLangCommand(root, "en", true)).resolves.toBe(
      "src/lang/en/messages.ts"
    );
    await expect(makeLangCommand(root, "not a locale")).rejects.toThrow(
      "BCP 47"
    );
  });

  test("lists created locales sorted", async () => {
    await makeLangCommand(root, "pt-BR");
    expect(await langListCommand(root)).toEqual(["en", "pt-BR"]);
    expect(await langListCommand(join(root, "missing"))).toEqual([]);
  });
});
