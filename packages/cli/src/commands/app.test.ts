// M8 app-command tests — scaffold, key generation, dispatch help coverage.

import { afterEach, describe, expect, test } from "bun:test";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { createCommand, keyGenerateCommand } from "./app";
import { main } from "./index";

const dirs: string[] = [];
function tempRoot(): string {
  const dir = mkdtempSync(join(tmpdir(), "kwiva-cli-"));
  dirs.push(dir);
  return dir;
}
afterEach(() => {
  while (dirs.length > 0)
    rmSync(dirs.pop() as string, { recursive: true, force: true });
});

describe("kwiva create", () => {
  test("scaffolds the documented folder tree with a package and config", async () => {
    const root = tempRoot();
    await createCommand(root, "demo-app");
    expect(existsSync(join(root, "demo-app/package.json"))).toBe(true);
    expect(existsSync(join(root, "demo-app/bootstrap/app.ts"))).toBe(true);
    expect(existsSync(join(root, "demo-app/src/config/database.ts"))).toBe(
      true
    );
    for (const section of ["cache", "kv", "storage", "mcp"]) {
      expect(existsSync(join(root, `demo-app/src/config/${section}.ts`))).toBe(
        true
      );
    }
    expect(existsSync(join(root, "demo-app/src/app/models"))).toBe(true);
    expect(
      existsSync(join(root, "demo-app/src/database/migrations/index.ts"))
    ).toBe(true);
  });

  test("rejects invalid names and existing targets", async () => {
    const root = tempRoot();
    expect(createCommand(root, "Bad_Name")).rejects.toThrow("invalid app name");
    await createCommand(root, "demo");
    expect(createCommand(root, "demo")).rejects.toThrow("already exists");
  });
});

describe("kwiva key:generate", () => {
  test("writes APP_KEY to .env once and refuses to rotate blindly", async () => {
    const root = tempRoot();
    await keyGenerateCommand(root);
    const env = await Bun.file(join(root, ".env")).text();
    expect(env).toMatch(/^APP_KEY=[A-Za-z0-9+/=]{44}$/m);
    expect(keyGenerateCommand(root)).rejects.toThrow("already set");
  });

  test("preserves existing .env content", async () => {
    const root = tempRoot();
    await Bun.write(join(root, ".env"), "PORT=1234");
    await keyGenerateCommand(root);
    const env = await Bun.file(join(root, ".env")).text();
    expect(env.startsWith("PORT=1234\nAPP_KEY=")).toBe(true);
  });
});

describe("kwiva help", () => {
  test("lists every M8 command", async () => {
    const lines: string[] = [];
    const original = console.log;
    console.log = (...args: unknown[]) => {
      lines.push(args.join(" "));
    };
    try {
      await main(["help"]);
    } finally {
      console.log = original;
    }
    const help = lines.join("\n");
    for (const command of [
      "kwiva create",
      "kwiva migrate",
      "kwiva migrate:generate",
      "kwiva migrate:status",
      "kwiva migrate:down",
      "kwiva seed",
      "kwiva task",
      "kwiva route:list",
      "kwiva key:generate",
    ]) {
      expect(help).toContain(command);
    }
  });
});
