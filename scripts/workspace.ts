// Workspace task runner (fallback orchestration while .moon/ config is parked
// on the old schema; see AGENTS.md Tooling). Runs a package script across every
// package: `bun run workspace <script>` (e.g. `bun run workspace typecheck`).

import { $ } from "bun";
import { readdirSync } from "node:fs";

const task = process.argv[2];
if (task === undefined) {
  console.error("usage: bun run workspace <script>");
  process.exit(1);
}

const packages = readdirSync("packages").filter((name) =>
  readdirSync(`packages/${name}`).includes("package.json")
);

let failed = false;
for (const pkg of packages) {
  process.stdout.write(`\n=== ${pkg}: ${task} ===\n`);
  try {
    await $`bun run --cwd packages/${pkg} ${task}`;
    process.stdout.write(`✓ ${pkg}: ${task}\n`);
  } catch {
    failed = true;
    process.stdout.write(`✗ ${pkg}: ${task}\n`);
  }
}

if (failed) process.exit(1);
