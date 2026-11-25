// Bun-native runtime gate (ADR-0009 engine seal, Bun-native runtime decision).
// Runtime package code must not import Node builtins. Tests, scripts, archive,
// and the two documented exceptions in docs/framework/bun-native-runtime.md
// are excluded.

import { describe, expect, test } from "bun:test";

import {
  bunJoinPath,
  bunResolvePath,
} from "../../packages/core/src/bun-native";

const ROOT = bunResolvePath(import.meta.dir, "../..");
const FORBIDDEN = /node:(fs|path|url|os|crypto)(\/|$)/;

/** Runtime files allowed to keep a Node builtin (see the exception doc). */
const EXCEPTIONS = new Set([
  "packages/core/src/context/auth-als.ts",
  "packages/core/src/context/batch-als.ts",
  "packages/core/src/context/request-als.ts",
  "packages/core/src/context/tenant-als.ts",
  "packages/core/src/context/transaction-als.ts",
  "packages/core/src/async/after-response.ts",
  "packages/core/src/helpers/ambient.ts",
  "packages/data/src/runtime/transaction.ts",
  "packages/auth/src/session/password.ts",
  "packages/storage/src/assets/assets.ts",
  "packages/data/src/dialect/pglite.ts",
]);

function specifiers(source: string): string[] {
  const out: string[] = [];
  const patterns = [
    /from\s+["']([^"']+)["']/g,
    /import\s*\(\s*["']([^"']+)["']\s*\)/g,
    /^\s*import\s+["']([^"']+)["']/gm,
  ];
  for (const pattern of patterns) {
    for (const match of source.matchAll(pattern)) {
      if (match[1] !== undefined) out.push(match[1]);
    }
  }
  return out;
}

describe("bun-native runtime", () => {
  test("runtime packages import no Node builtins", async () => {
    const violations: string[] = [];
    const glob = new Bun.Glob("packages/*/src/**/*.ts");
    for await (const entry of glob.scan({ cwd: ROOT })) {
      const normalized = entry.split("\\").join("/");
      if (normalized.includes(".test.")) continue;
      if (EXCEPTIONS.has(normalized)) continue;
      const source = await Bun.file(bunJoinPath(ROOT, normalized)).text();
      for (const specifier of specifiers(source)) {
        if (FORBIDDEN.test(specifier)) {
          violations.push(`${normalized}: ${specifier}`);
        }
      }
    }
    expect(violations).toEqual([]);
  });
});
