// Decomposition ratchet (AGENTS.md / engineering-coding-standard).
// No source file may exceed the file budget; no non-test function may exceed
// the function budget. Files/functions that are currently over budget are
// recorded in a baseline and may only shrink. Baselines are generated on first
// run and committed; re-generate (delete the file) only when the oversize set
// legitimately changes.
//
// Budgets are the R1.7 targets (§1.1: file ≤ ~400 lines, function ≤ ~80).

import { describe, expect, test } from "bun:test";
import { existsSync } from "node:fs";
import { readFile, writeFile } from "node:fs/promises";
import ts from "typescript";

const FILE_BUDGET = 400;
const FUNCTION_BUDGET = 80;
const FILE_BASELINE = new URL("./size-budget.baseline.json", import.meta.url);
const FUNCTION_BASELINE = new URL(
  "./function-budget.baseline.json",
  import.meta.url
);

interface Baseline {
  budget: number;
  oversize: Record<string, number>;
}

function lineCount(source: string): number {
  const lines = source.split("\n");
  if (lines.length > 0 && lines[lines.length - 1] === "") lines.pop();
  return lines.length;
}

async function sourceFiles(): Promise<string[]> {
  const files: string[] = [];
  const glob = new Bun.Glob("packages/*/src/**/*.{ts,tsx}");
  for await (const entry of glob.scan({ cwd: ".", absolute: false })) {
    const normalized = entry.replace(/\\/g, "/");
    if (normalized.endsWith(".test.ts") || normalized.endsWith(".test-d.ts"))
      continue;
    if (normalized.includes("__snapshots__")) continue;
    files.push(normalized);
  }
  return files.sort();
}

async function measure(): Promise<Record<string, number>> {
  const sizes: Record<string, number> = {};
  for (const file of await sourceFiles()) {
    sizes[file] = lineCount(await readFile(file, "utf8"));
  }
  return sizes;
}

interface FunctionSize {
  key: string;
  lines: number;
}

function functionName(
  node: ts.FunctionLikeDeclaration,
  source: ts.SourceFile
): string {
  if (node.name !== undefined) return node.name.getText(source);
  const parent: ts.Node | undefined = node.parent;
  if (
    parent !== undefined &&
    (ts.isVariableDeclaration(parent) ||
      ts.isPropertyAssignment(parent) ||
      ts.isPropertyDeclaration(parent)) &&
    parent.name !== undefined
  ) {
    return parent.name.getText(source);
  }
  return `anonymous@${source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1}`;
}

/** Measure every function/method/accessor span (non-test files only). */
async function measureFunctions(): Promise<FunctionSize[]> {
  const kinds = new Set<ts.SyntaxKind>([
    ts.SyntaxKind.FunctionDeclaration,
    ts.SyntaxKind.FunctionExpression,
    ts.SyntaxKind.ArrowFunction,
    ts.SyntaxKind.MethodDeclaration,
    ts.SyntaxKind.Constructor,
    ts.SyntaxKind.GetAccessor,
    ts.SyntaxKind.SetAccessor,
  ]);

  const sizes: FunctionSize[] = [];
  for (const file of await sourceFiles()) {
    if (file.includes("/tests/") || file.includes("/fixtures/")) continue;
    const source = await Bun.file(file).text();
    const sf = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
    const visit = (node: ts.Node): void => {
      if (kinds.has(node.kind)) {
        const fn = node as ts.FunctionLikeDeclaration;
        if (fn.body !== undefined) {
          const start = sf.getLineAndCharacterOfPosition(
            node.getStart(sf)
          ).line;
          const end = sf.getLineAndCharacterOfPosition(node.getEnd()).line;
          sizes.push({
            key: `${file}::${functionName(fn, sf)}`,
            lines: end - start + 1,
          });
        }
      }
      ts.forEachChild(node, visit);
    };
    visit(sf);
  }
  return sizes;
}

async function loadFileBaseline(): Promise<Baseline> {
  if (existsSync(FILE_BASELINE)) {
    return JSON.parse(await readFile(FILE_BASELINE, "utf8")) as Baseline;
  }
  if (process.env["KWIVA_UPDATE_BASELINES"] !== "1") {
    throw new Error(
      `size-budget: missing baseline ${FILE_BASELINE}; re-run with KWIVA_UPDATE_BASELINES=1 to create it`
    );
  }
  const sizes = await measure();
  const oversize: Record<string, number> = {};
  for (const [file, count] of Object.entries(sizes)) {
    if (count > FILE_BUDGET) oversize[file] = count;
  }
  const baseline: Baseline = { budget: FILE_BUDGET, oversize };
  await writeFile(FILE_BASELINE, `${JSON.stringify(baseline, null, 2)}\n`);
  process.stdout.write(
    `size-budget: wrote file baseline (${Object.keys(oversize).length} oversize files)\n`
  );
  return baseline;
}

async function loadFunctionBaseline(): Promise<Baseline> {
  if (existsSync(FUNCTION_BASELINE)) {
    return JSON.parse(await readFile(FUNCTION_BASELINE, "utf8")) as Baseline;
  }
  if (process.env["KWIVA_UPDATE_BASELINES"] !== "1") {
    throw new Error(
      `size-budget: missing baseline ${FUNCTION_BASELINE}; re-run with KWIVA_UPDATE_BASELINES=1 to create it`
    );
  }
  const sizes = await measureFunctions();
  const oversize: Record<string, number> = {};
  for (const { key, lines } of sizes) {
    if (lines > FUNCTION_BUDGET) {
      oversize[key] = Math.max(oversize[key] ?? 0, lines);
    }
  }
  const baseline: Baseline = { budget: FUNCTION_BUDGET, oversize };
  await writeFile(FUNCTION_BASELINE, `${JSON.stringify(baseline, null, 2)}\n`);
  process.stdout.write(
    `size-budget: wrote function baseline (${Object.keys(oversize).length} oversize functions)\n`
  );
  return baseline;
}

describe("size-budget", () => {
  test("no source file exceeds the file budget or its recorded baseline", async () => {
    const baseline = await loadFileBaseline();
    const sizes = await measure();
    const violations: string[] = [];

    for (const [file, count] of Object.entries(sizes)) {
      const limit = baseline.oversize[file] ?? baseline.budget;
      if (count > limit) {
        violations.push(`${file}: ${count} lines (limit ${limit})`);
      }
    }

    expect(violations).toEqual([]);
  }, 30_000);

  test("no function exceeds the function budget or its recorded baseline", async () => {
    const baseline = await loadFunctionBaseline();
    const sizes = await measureFunctions();
    const violations: string[] = [];

    for (const { key, lines } of sizes) {
      const limit = baseline.oversize[key] ?? baseline.budget;
      if (lines > limit) {
        violations.push(`${key}: ${lines} lines (limit ${limit})`);
      }
    }

    expect(violations).toEqual([]);
  }, 30_000);
});
