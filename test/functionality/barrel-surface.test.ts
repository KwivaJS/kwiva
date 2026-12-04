// Public barrel-surface snapshot (guards the R1 "no app-facing API change"
// invariant). Resolves every package entry point to its full set of exported
// symbols (following `export *` / named re-exports) and compares it to a
// committed snapshot. Snapshot is generated on first run.
//
// R1 (pure refactor) must leave this snapshot byte-for-byte identical; R2a/R2b
// may only add symbols.

import { describe, expect, test } from "bun:test";
import { existsSync, statSync } from "node:fs";
import { readFile, readdir, writeFile } from "node:fs/promises";
import { dirname, join, normalize } from "node:path";

function isFile(path: string): boolean {
  try {
    return statSync(path).isFile();
  } catch {
    return false;
  }
}

const ROOT = join(import.meta.dir, "../..");
const SNAPSHOT = new URL("./barrel-surface.snapshot.json", import.meta.url);

const IDENT = "[A-Za-z_$][\\w$]*";

function rel(path: string): string {
  return normalize(path)
    .replace(/\\/g, "/")
    .replace(`${ROOT.replace(/\\/g, "/")}/`, "");
}

async function entryPoints(): Promise<string[]> {
  const dir = join(ROOT, "packages");
  const entries: string[] = [];
  for (const name of await readdir(dir)) {
    let pkg: {
      exports?: Record<string, string | Record<string, string>>;
    };
    try {
      pkg = JSON.parse(await readFile(join(dir, name, "package.json"), "utf8"));
    } catch {
      continue;
    }
    const map = pkg.exports ?? { ".": "./src/index.ts" };
    const seen = new Set<string>();
    for (const value of Object.values(map)) {
      const target =
        typeof value === "string" ? value : (value.bun ?? value.import ?? "");
      if (target === "" || seen.has(target)) continue;
      seen.add(target);
      entries.push(rel(join(dir, name, target)));
    }
  }
  return entries.sort();
}

function resolveModule(fromRel: string, specifier: string): string | undefined {
  if (!specifier.startsWith(".")) return undefined;
  const base = normalize(join(ROOT, dirname(fromRel), specifier));
  const noExt = base.replace(/\.(js|jsx|ts|tsx|mjs|cjs)$/, "");
  const candidates = [
    base,
    `${base}.ts`,
    `${base}.tsx`,
    `${noExt}.ts`,
    `${noExt}.tsx`,
    `${noExt}/index.ts`,
    `${base}/index.ts`,
  ];
  for (const candidate of candidates) {
    if (isFile(candidate)) return candidate;
  }
  return undefined;
}

function namesFromList(list: string): string[] {
  const names: string[] = [];
  for (const raw of list.split(",")) {
    const item = raw.trim().replace(/^type\s+/, "");
    if (item === "") continue;
    const parts = item.split(/\s+as\s+/);
    const name = (parts[parts.length - 1] ?? "").trim();
    if (name !== "") names.push(name);
  }
  return names;
}

async function exportedNames(
  file: string,
  seen: Set<string>
): Promise<Set<string>> {
  const names = new Set<string>();
  if (seen.has(file)) return names;
  seen.add(file);

  let source: string;
  try {
    source = await readFile(file, "utf8");
  } catch {
    return names;
  }

  for (const match of source.matchAll(
    /export\s+(?:type\s+)?\{([^}]*)\}(?:\s*from\s*["']([^"']+)["'])?/g
  )) {
    for (const name of namesFromList(match[1] ?? "")) names.add(name);
  }

  for (const match of source.matchAll(
    new RegExp(
      `export\\s*\\*\\s*as\\s+(${IDENT})\\s+from\\s*["']([^"']+)["']`,
      "g"
    )
  )) {
    if (match[1] !== undefined) names.add(match[1]);
  }

  for (const match of source.matchAll(
    /export\s*\*\s*from\s*["']([^"']+)["']/g
  )) {
    const target = resolveModule(rel(file), match[1] ?? "");
    if (target === undefined) continue;
    for (const name of await exportedNames(target, seen)) names.add(name);
  }

  const declarationPatterns = [
    new RegExp(
      `export\\s+(?:declare\\s+)?(?:async\\s+)?function\\s+(${IDENT})`,
      "g"
    ),
    new RegExp(
      `export\\s+(?:declare\\s+)?(?:const|let|var)\\s+(${IDENT})`,
      "g"
    ),
    new RegExp(
      `export\\s+(?:declare\\s+)?(?:abstract\\s+)?class\\s+(${IDENT})`,
      "g"
    ),
    new RegExp(`export\\s+(?:declare\\s+)?interface\\s+(${IDENT})`, "g"),
    new RegExp(`export\\s+(?:declare\\s+)?type\\s+(${IDENT})`, "g"),
    new RegExp(`export\\s+(?:declare\\s+)?enum\\s+(${IDENT})`, "g"),
  ];
  for (const pattern of declarationPatterns) {
    for (const match of source.matchAll(pattern)) {
      if (match[1] !== undefined) names.add(match[1]);
    }
  }

  if (/export\s+default\b/.test(source)) names.add("default");

  return names;
}

async function surface(): Promise<Record<string, string[]>> {
  const out: Record<string, string[]> = {};
  for (const entry of await entryPoints()) {
    const names = await exportedNames(join(ROOT, entry), new Set());
    out[entry] = [...names].sort();
  }
  return out;
}

describe("barrel-surface", () => {
  test("public exports match the committed snapshot", async () => {
    const current = await surface();

    if (!existsSync(SNAPSHOT)) {
      if (process.env["KWIVA_UPDATE_BASELINES"] !== "1") {
        throw new Error(
          `barrel-surface: missing snapshot ${SNAPSHOT}; re-run with KWIVA_UPDATE_BASELINES=1 to create it`
        );
      }
      await writeFile(SNAPSHOT, `${JSON.stringify(current, null, 2)}\n`);
      process.stdout.write("barrel-surface: wrote snapshot\n");
      return;
    }

    const expected = JSON.parse(await readFile(SNAPSHOT, "utf8")) as Record<
      string,
      string[]
    >;

    const diff: string[] = [];
    for (const entry of new Set([
      ...Object.keys(expected),
      ...Object.keys(current),
    ])) {
      const before = new Set(expected[entry] ?? []);
      const after = new Set(current[entry] ?? []);
      for (const name of before) {
        if (!after.has(name)) diff.push(`- ${entry}: ${name}`);
      }
      for (const name of after) {
        if (!before.has(name)) diff.push(`+ ${entry}: ${name}`);
      }
    }

    expect(diff).toEqual([]);
  });
});
