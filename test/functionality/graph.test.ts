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

/** Every bare-module specifier imported anywhere inside a package directory. */
async function sourceImports(pkgDir: string): Promise<Set<string>> {
  const specifiers = new Set<string>();
  const glob = new Bun.Glob("**/*.{ts,tsx,js,mjs,cjs}");
  for await (const entry of glob.scan({ cwd: pkgDir, absolute: false })) {
    const normalized = entry.replace(/\\/g, "/");
    if (normalized.includes("node_modules") || normalized.includes("/dist/"))
      continue;
    const source = await readFile(join(pkgDir, entry), "utf8");
    for (const pattern of [
      /from\s+["']([^"']+)["']/g,
      /import\s*\(\s*["']([^"']+)["']\s*\)/g,
      /^\s*import\s+["']([^"']+)["']/gm,
    ]) {
      for (const match of source.matchAll(pattern)) {
        if (match[1] !== undefined) specifiers.add(match[1]);
      }
    }
  }
  return specifiers;
}

/**
 * Unused dependencies tolerated as a ratchet: the set must never grow. Each
 * remaining entry is reserved for imminent work (`@clack/*`, `leven` → CLI
 * generators; `@scalar/types` → OpenAPI).
 */
const KNOWN_UNUSED = new Set([
  "@kwiva/cli: @clack/core",
  "@kwiva/cli: @clack/prompts",
  "@kwiva/cli: leven",
  "@kwiva/http: @scalar/types",
]);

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

  test("no unused runtime dependencies", async () => {
    const pkgs = await packageJsons();
    const unused: string[] = [];
    for (const { path, json } of pkgs) {
      const pkgDir = join(import.meta.dir, "../../packages", path);
      const specifiers = await sourceImports(pkgDir);
      for (const dep of Object.keys(json.dependencies ?? {})) {
        const used = [...specifiers].some(
          (specifier) => specifier === dep || specifier.startsWith(`${dep}/`)
        );
        if (!used) unused.push(`${json.name}: ${dep}`);
      }
    }
    const unbaselined = unused.filter((entry) => !KNOWN_UNUSED.has(entry));
    expect(unbaselined).toEqual([]);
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
