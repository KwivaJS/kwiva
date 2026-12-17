// Public declarations are Kwiva-owned: engine types never cross the seam.
//
// Every source file's declarations are emitted with TypeScript's isolated
// declaration emit (syntactic, no type checking) and the emitted `.d.ts` text
// is checked for engine imports or engine type names. Internal implementation
// modules may import the engine; only declarations are inspected.

import { describe, expect, test } from "bun:test";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

import * as ts from "typescript";

import type { AuthInstance } from "./server/instance";

const SRC = import.meta.dir;
const ENGINE_IMPORT = /from\s+["'](?:better-auth|@better-auth\/)/;
const ENGINE_TYPE = /\b(?:BetterAuthOptions|InferSession|InferUser)\b/;

function sourceFiles(): string[] {
  return readdirSync(SRC, { recursive: true })
    .map((entry) => String(entry).replace(/\\/g, "/"))
    .filter(
      (entry) =>
        entry.endsWith(".ts") &&
        !entry.endsWith(".d.ts") &&
        !entry.endsWith(".test.ts")
    )
    .sort();
}

function emitDeclarations(file: string): string {
  const source = readFileSync(join(SRC, file), "utf8");
  return ts.transpileDeclaration(source, {
    fileName: file,
    compilerOptions: {
      declaration: true,
      target: ts.ScriptTarget.ESNext,
      module: ts.ModuleKind.ESNext,
    },
  }).outputText;
}

describe("public declarations", () => {
  test("the barrel exports no engine type names", () => {
    const barrel = readFileSync(join(SRC, "index.ts"), "utf8");
    expect(barrel).not.toMatch(ENGINE_IMPORT);
    for (const name of [
      "BetterAuthInstance",
      "BetterAuthOptions",
      "InferSession",
      "InferUser",
    ]) {
      expect(barrel).not.toMatch(new RegExp(`\\b${name}\\b`));
    }
  });

  test("AuthInstance is a minimal Kwiva-owned structural seam", async () => {
    // Compiles only if AuthInstance is not the engine's full instance type.
    const fake: AuthInstance = {
      handler: async () => new Response(null, { status: 204 }),
      api: { getSession: async () => null },
    };
    expect(await fake.api.getSession({ headers: new Headers() })).toBeNull();
    expect(await fake.handler(new Request("http://localhost/"))).toBeInstanceOf(
      Response
    );
  });

  for (const file of sourceFiles()) {
    test(`no engine types in declarations: ${file}`, () => {
      const emitted = emitDeclarations(file);
      expect(emitted).not.toMatch(ENGINE_IMPORT);
      expect(emitted).not.toMatch(ENGINE_TYPE);
    });
  }
});
