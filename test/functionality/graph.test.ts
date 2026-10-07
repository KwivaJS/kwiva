// Package dependency graph gate (ADR-0009, ADR-0013).
// Reads every package.json and asserts the graph invariants: core has zero
// @kwiva/* dependencies, no package depends on @kwiva/cli, and the @kwiva/*
// dependency graph has no cycles.

import { describe, expect, test } from "bun:test";
import { readFile, readdir } from "node:fs/promises";
import { join } from "node:path";

interface PackageJson {
  name?: string;
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
}

async function packageJsons(): Promise<
  Array<{ path: string; json: PackageJson }>
> {
  const dir = join(import.meta.dir, "../../packages");
  const names = await readdir(dir);
  const out: Array<{ path: string; json: PackageJson }> = [];
  for (const name of names) {
    const pkg = join(dir, name, "package.json");
    let raw: string;
    try {
      raw = await readFile(pkg, "utf8");
    } catch {
      continue; // not a package (stray dir) — skip
    }
    const json = JSON.parse(raw) as PackageJson;
    out.push({ path: name, json });
  }
  return out;
}

function kwivaDeps(json: PackageJson): string[] {
  return Object.keys(json.dependencies ?? {}).filter((dep) =>
    dep.startsWith("@kwiva/")
  );
}

describe("package dependency graph", () => {
  test("every package is @kwiva/*", async () => {
    const pkgs = await packageJsons();
    for (const { json } of pkgs) expect(json.name).toMatch(/^@kwiva\//);
  });

  test("@kwiva/core has zero @kwiva/* dependencies", async () => {
    const core = (await packageJsons()).find(
      (p) => p.json.name === "@kwiva/core"
    );
    expect(core).toBeDefined();
    expect(kwivaDeps(core!.json)).toEqual([]);
  });

  test("no package depends on @kwiva/cli", async () => {
    const pkgs = await packageJsons();
    for (const { json } of pkgs)
      expect(kwivaDeps(json)).not.toContain("@kwiva/cli");
  });

  test("contains no cycles", async () => {
    const pkgs = await packageJsons();
    const byName = new Map(pkgs.map((p) => [p.json.name, p.json]));
    const visiting = new Set<string>();
    const visited = new Set<string>();

    const visit = (name: string, trail: string[]): void => {
      if (visiting.has(name)) {
        throw new Error(`cycle: ${[...trail, name].join(" → ")}`);
      }
      if (visited.has(name)) return;
      visiting.add(name);
      const deps = kwivaDeps(byName.get(name) ?? {});
      for (const dep of deps) visit(dep, [...trail, name]);
      visiting.delete(name);
      visited.add(name);
    };

    for (const name of byName.keys()) visit(name, []);
  });
});
