// Workspace task runner (fallback orchestration while .moon/ config is parked
// on the old schema; see AGENTS.md Tooling). Runs a package script across every
// package in parallel: `bun run workspace <script>`.
//
// `KWIVA_WORKSPACE_CONCURRENCY` bounds the pool (default: CPU count, max 8).
// Each package's output is buffered and printed as one block so parallel runs
// stay readable. The runner continues after a failure and exits non-zero at the
// end, matching the CI gate.

import { readdirSync } from "node:fs";
import { availableParallelism } from "node:os";

const task = process.argv[2];
if (task === undefined) {
  console.error("usage: bun run workspace <script>");
  process.exit(1);
}

const packages = readdirSync("packages").filter((name) =>
  readdirSync(`packages/${name}`).includes("package.json")
);

const requested = Number(process.env["KWIVA_WORKSPACE_CONCURRENCY"] ?? "");
const concurrency =
  Number.isInteger(requested) && requested > 0
    ? requested
    : Math.min(availableParallelism(), 8);

interface Result {
  readonly pkg: string;
  readonly code: number;
  readonly stdout: string;
  readonly stderr: string;
}

async function runPackage(pkg: string): Promise<Result> {
  const child = Bun.spawn(["bun", "run", "--cwd", `packages/${pkg}`, task], {
    stdout: "pipe",
    stderr: "pipe",
  });
  const [stdout, stderr] = await Promise.all([
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
  ]);
  return { pkg, code: await child.exited, stdout, stderr };
}

function report(result: Result): void {
  const mark = result.code === 0 ? "✓" : "✗";
  process.stdout.write(
    `\n=== ${result.pkg}: ${task} ===\n${result.stdout}${result.stderr}${mark} ${result.pkg}: ${task}\n`
  );
}

const queue = [...packages];
let failed = false;

async function worker(): Promise<void> {
  for (;;) {
    const pkg = queue.shift();
    if (pkg === undefined) return;
    const result = await runPackage(pkg);
    if (result.code !== 0) failed = true;
    report(result);
  }
}

await Promise.all(
  Array.from({ length: Math.min(concurrency, packages.length) }, worker)
);

if (failed) process.exit(1);
