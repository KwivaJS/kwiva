# Phase 1 Verification Gate

Run after all R1–R6 are committed. Every command must be actually run and output read — "the fix looks right" is not this gate.

## Commands

```bash
# 1. Lockfile updated for R1's dependency removals
bun install

# 2. Typecheck: 0 errors across all 17 packages
bun run check

# 3. Affected package tests green
bun test packages/auth packages/react packages/ui packages/testing packages/data

# 4. ADR drift guard: no "zero dependency" + "tanstack" co-occurrence
grep -rn "zero dependency" docs/framework/adr/0005-*.md docs/framework/adr/0016-*.md
# Expected: no output

# 5. Engine leak fix: no drizzle-orm types in @kwiva/data's public .d.ts
tsc --emitDeclarationOnly -p packages/data
# Inspect packages/data/dist/index.d.ts: should not reference SQLiteTableWithColumns or any drizzle-orm type

# 6. Dependency completeness test passes
bun test test/functionality/graph.test.ts

# 7. Docs-drift guard test passes
bun test test/functionality/adr-docs-drift.test.ts
```

## Acceptance criteria

| Check | Expected | Fail action |
|---|---|---|
| `bun run check` | 0 errors | Fix type errors before proceeding |
| `bun test` (affected packages) | All pass | Fix test failures |
| `grep "zero dependency"` | No output | ADR-0024 not landed correctly — review R4 |
| `tsc --emitDeclarationOnly` | No drizzle types in d.ts | buildTable still leaking — review R3 |
| `graph.test.ts` | Pass | R1 removed a used dep or R2 has a bug |
| `adr-docs-drift.test.ts` | Pass | ADR-0024 didn't fully supersed the claim |

## Do NOT report Phase 1 complete unless every line above was actually run and output matched the expectation.
