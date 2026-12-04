// Local replica of the CI pipeline. Run with `bun run ci`. Exits non-zero if
// any stage fails, so it behaves like the CI gate on a developer machine.
// Stages are aligned to the milestone gates in docs/phases/00-master-plan.md.

import { $ } from "bun";
import { readdirSync } from "node:fs";

/** Run `typecheck` + `test` in every example that declares them. */
async function verifyExamples(): Promise<void> {
  const examples = readdirSync("examples").filter((name) =>
    readdirSync(`examples/${name}`).includes("package.json")
  );
  for (const example of examples) {
    const manifest = JSON.parse(
      await Bun.file(`examples/${example}/package.json`).text()
    ) as { scripts?: Record<string, string> };
    for (const task of ["typecheck", "test"]) {
      if (manifest.scripts?.[task] === undefined) continue;
      process.stdout.write(`\n--- examples/${example}: ${task} ---\n`);
      await $`bun run --cwd examples/${example} ${task}`;
    }
  }
}

const stages: Array<{ name: string; run: () => Promise<unknown> }> = [
  { name: "typecheck", run: () => $`bun run typecheck` },
  { name: "lint", run: () => $`bun run lint` },
  { name: "unit", run: () => $`bun run test` },
  { name: "examples (typecheck + test)", run: verifyExamples },
  { name: "build", run: () => $`bun run build` },
  {
    name: "functionality (test/functionality)",
    run: () => $`bun test test/functionality/ --path-ignore-patterns="archive"`,
  },
];

const failures: string[] = [];

for (const stage of stages) {
  process.stdout.write(`\n=== ${stage.name} ===\n`);
  try {
    await stage.run();
    process.stdout.write(`✓ ${stage.name}\n`);
  } catch (error) {
    process.stdout.write(`✗ ${stage.name}\n`);
    failures.push(stage.name);
    void error;
  }
}

if (failures.length > 0) {
  process.stderr.write(`\nci:validate failed: ${failures.join(", ")}\n`);
  process.exit(1);
}

process.stdout.write("\nci:validate: all stages passed.\n");
