// Folder convention (engineering-coding-standard Rule 11).
// Every domain folder under a package's `src/` must expose an `index.ts`
// barrel. Test/fixture/snapshot folders are exempt. Folders that currently
// violate the rule are recorded in a baseline and may only be resolved, never
// added to. Baseline is generated on first run and committed.

import { describe, expect, test } from "bun:test";
import { existsSync } from "node:fs";
import { readFile, readdir, writeFile } from "node:fs/promises";
import { join } from "node:path";

const BASELINE = new URL("./folder-convention.baseline.json", import.meta.url);
const EXEMPT = new Set([
  "tests",
  "fixtures",
  "__snapshots__",
  "node_modules",
  "dist",
]);

interface Baseline {
  missingIndex: string[];
}

async function packageNames(): Promise<string[]> {
  const dir = join(import.meta.dir, "../../packages");
  const names = await readdir(dir);
  const out: string[] = [];
  for (const name of names) {
    try {
      await readFile(join(dir, name, "package.json"), "utf8");
      out.push(name);
    } catch {
      // stray dir — skip
    }
  }
  return out.sort();
}

async function domainDirs(): Promise<string[]> {
  const found: string[] = [];
  for (const pkg of await packageNames()) {
    const root = join(import.meta.dir, "../../packages", pkg, "src");
    const walk = async (rel: string, absolute: string): Promise<void> => {
      const entries = await readdir(absolute, { withFileTypes: true });
      for (const entry of entries) {
        if (!entry.isDirectory()) continue;
        if (EXEMPT.has(entry.name)) continue;
        const relPath = rel === "" ? entry.name : `${rel}/${entry.name}`;
        found.push(`packages/${pkg}/src/${relPath}`);
        await walk(relPath, join(absolute, entry.name));
      }
    };
    try {
      await walk("", root);
    } catch {
      // package has no src — skip
    }
  }
  return found.sort();
}

async function loadBaseline(violations: string[]): Promise<Baseline> {
  if (existsSync(BASELINE)) {
    return JSON.parse(await readFile(BASELINE, "utf8")) as Baseline;
  }
  if (process.env["KWIVA_UPDATE_BASELINES"] !== "1") {
    throw new Error(
      `folder-convention: missing baseline ${BASELINE}; re-run with KWIVA_UPDATE_BASELINES=1 to create it`
    );
  }
  const baseline: Baseline = { missingIndex: violations };
  await writeFile(BASELINE, `${JSON.stringify(baseline, null, 2)}\n`);
  process.stdout.write(
    `folder-convention: wrote baseline (${violations.length} dirs missing index.ts)\n`
  );
  return baseline;
}

describe("folder-convention", () => {
  test("every domain folder under src has an index.ts", async () => {
    const violations: string[] = [];
    for (const dir of await domainDirs()) {
      if (!existsSync(join(import.meta.dir, "../..", dir, "index.ts"))) {
        violations.push(dir);
      }
    }

    const baseline = await loadBaseline(violations);
    const allowed = new Set(baseline.missingIndex);
    const unexpected = violations.filter((dir) => !allowed.has(dir));

    expect(unexpected).toEqual([]);
  });
});
