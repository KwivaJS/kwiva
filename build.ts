/**
 * Shared build script for all @kwivajs/* packages.
 * Each package calls this via: "build": "bun run ../../build.ts"
 *
 * Builds TypeScript source from src/index.ts to dist/ with .js and .d.ts output.
 * Uses tsc for type declarations and bundler-mode transpilation for JS.
 */

import { $ } from "bun";
import { existsSync, rmSync } from "node:fs";
import { join } from "node:path";

const pkgDir = process.cwd();
const srcDir = join(pkgDir, "src");
const distDir = join(pkgDir, "dist");
const tsconfigPath = join(pkgDir, "tsconfig.json");

if (!existsSync(tsconfigPath)) {
  console.error(`No tsconfig.json found in ${pkgDir}`);
  process.exit(1);
}

// Clean dist
if (existsSync(distDir)) {
  rmSync(distDir, { recursive: true, force: true });
}

// Build with tsc
try {
  await $`bunx tsc --project ${tsconfigPath}`.cwd(pkgDir);
  // tsc emits src/**/*.test.ts into dist as well. Those compiled copies are
  // stale between builds and get picked up by `bun test`, producing duplicate
  // failures. Strip them from the published output; sources remain typechecked.
  const compiledTests = new Bun.Glob("**/*.test.*");
  for await (const entry of compiledTests.scan({ cwd: distDir })) {
    rmSync(join(distDir, entry), { force: true });
  }
  console.log(`✓ ${pkgDir.split("/").pop()} built successfully`);
} catch (err) {
  console.error(`✗ Build failed for ${pkgDir}`);
  process.exit(1);
}
