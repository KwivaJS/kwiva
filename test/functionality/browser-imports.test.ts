// Browser-reachable code (client, ui render) must not import the root
// `@kwivajs/core` barrel: it re-exports Bun filesystem helpers and the
// `node:async_hooks` context exception (ADR decision 12.12). Subpaths
// (`@kwivajs/core/guards`, `/values`, `/html`, `/errors`, `/standard-schema`) are
// safe. Type-only imports are erased and therefore allowed; `ui/render/server.ts`
// is server-only and documented as never entering a browser bundle.

import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";

import { describe, expect, test } from "bun:test";

const ROOT = join(import.meta.dir, "../..");
const PACKAGES = ["client", "ui", "ui-kit", "panel"] as const;
const SERVER_ONLY = new Set([
  "packages/ui/src/render/server.ts",
  // Build-time and bootstrap code: never part of a browser bundle.
  "packages/panel/src/build/",
  "packages/panel/src/server/",
]);

async function* sourceFiles(dir: string): AsyncGenerator<string> {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    if (entry.name === "node_modules" || entry.name === "dist") continue;
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      yield* sourceFiles(path);
    } else if (
      /\.(ts|tsx)$/.test(entry.name) &&
      !entry.name.endsWith(".test.ts") &&
      !entry.name.endsWith(".type.test.ts")
    ) {
      yield path;
    }
  }
}

function isTypeOnly(statement: string): boolean {
  return /\b(?:import|export)\s+type\b/.test(statement);
}

describe("browser-safe core imports", () => {
  test("client and browser-reachable ui source use core subpaths", async () => {
    const violations: string[] = [];
    for (const pkg of PACKAGES) {
      for await (const file of sourceFiles(
        join(ROOT, "packages", pkg, "src")
      )) {
        const relative = file.slice(ROOT.length + 1).replace(/\\/g, "/");
        if ([...SERVER_ONLY].some((part) => relative.includes(part))) continue;
        const source = await readFile(file, "utf8");
        const lines = source.split("\n");
        for (let i = 0; i < lines.length; i++) {
          if (!/from\s+["']@kwivajs\/core["']/.test(lines[i] ?? "")) continue;
          const statement = lines.slice(Math.max(0, i - 12), i + 1).join("\n");
          if (!isTypeOnly(statement)) violations.push(`${relative}:${i + 1}`);
        }
      }
    }
    expect(violations).toEqual([]);
  });
});
