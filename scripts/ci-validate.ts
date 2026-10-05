// Local replica of the CI pipeline. Run with `bun run ci`. Exits non-zero if
// any stage fails, so it behaves like the CI gate on a developer machine.
// Stages are aligned to the milestone gates in docs/phases/00-master-plan.md.

import { $ } from "bun";

const stages: Array<{ name: string; run: () => Promise<unknown> }> = [
  { name: "typecheck (moon :typecheck)", run: () => $`bun run typecheck` },
  { name: "unit (moon :test)", run: () => $`bun run test` },
  { name: "build (moon :build)", run: () => $`bun run build` },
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
