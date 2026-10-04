// Local replica of the CI pipeline (see engineering/02-testing.md and
// .github/workflows/ci.yml). Run with `bun run ci:validate`. Exits non-zero
// if any stage fails, so it behaves like the CI gate on a developer machine.

import { $ } from 'bun'

const stages: Array<{ name: string; run: () => Promise<unknown> }> = [
  { name: 'typecheck (moon :typecheck)', run: () => $`bun run check` },
  { name: 'unit (moon :test)', run: () => $`bun run test:package` },
  { name: 'build (moon :build)', run: () => $`bun run build` },
  { name: 'functionality (test/functionality)', run: () => $`bun run test:functionality` },
  { name: 'examples (examples/*)', run: () => $`bun run test:examples` },
  { name: 'type tests (test/types)', run: () => $`bun run test:types` },
]

const failures: string[] = []

for (const stage of stages) {
  process.stdout.write(`\n=== ${stage.name} ===\n`)
  try {
    await stage.run()
    process.stdout.write(`✓ ${stage.name}\n`)
  } catch (error) {
    process.stdout.write(`✗ ${stage.name}\n`)
    failures.push(stage.name)
    void error
  }
}

if (failures.length > 0) {
  process.stderr.write(`\nci:validate failed: ${failures.join(', ')}\n`)
  process.exit(1)
}

process.stdout.write('\nci:validate: all stages passed.\n')