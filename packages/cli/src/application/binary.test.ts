import { describe, expect, test } from "bun:test";
import { join } from "node:path";

import { CLI_VERSION } from "./run";

const root = join(import.meta.dir, "../..");
const bin = join(root, "bin", "kwiva");

async function runBinary(
  args: ReadonlyArray<string>
): Promise<{ code: number; stdout: string; stderr: string }> {
  const proc = Bun.spawn(["bun", bin, ...args], {
    cwd: root,
    stdout: "pipe",
    stderr: "pipe",
  });
  const stdout = await new Response(proc.stdout).text();
  const stderr = await new Response(proc.stderr).text();
  const code = await proc.exited;
  return { code, stdout, stderr };
}

describe("kwiva binary", () => {
  test("prints version", async () => {
    const result = await runBinary(["--version"]);
    expect(result.code).toBe(0);
    expect(result.stdout.trim()).toBe(`Kwiva Framework v${CLI_VERSION}`);
  }, 60_000);

  test("prints version through kwiva version, -V, quiet, and JSON modes", async () => {
    for (const args of [["version"], ["-V"], ["version", "--quiet"]]) {
      const result = await runBinary(args);
      expect(result.code).toBe(0);
      expect(result.stdout.trim()).toBe(`Kwiva Framework v${CLI_VERSION}`);
      expect(result.stderr).toBe("");
    }
    const json = await runBinary(["version", "--json", "--no-ansi"]);
    expect(json.code).toBe(0);
    expect(JSON.parse(json.stdout)).toEqual({
      name: "Kwiva Framework",
      version: CLI_VERSION,
      package: "@kwivajs/cli",
      cli: "kwiva",
      cliVersion: CLI_VERSION,
    });
    expect(json.stdout).not.toContain("\u001b[");
  }, 60_000);

  test("list --json emits machine-readable output without prose", async () => {
    const result = await runBinary(["list", "--json", "--no-ansi"]);
    expect(result.code).toBe(0);
    const parsed = JSON.parse(result.stdout) as Array<{ name: string }>;
    const names = parsed.map((command) => command.name);
    expect(names).toContain("list");
    expect(names).toContain("make:model");
    expect(result.stdout).not.toContain("kwiva — available commands");
  }, 60_000);
});
