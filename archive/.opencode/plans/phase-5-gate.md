# Phase 5 Verification Gate

Run after R19 is committed.

## Pre-split gate (must pass BEFORE any file is moved)

```bash
# Characterization test must exist and pass against current monolithic index.ts
bun test packages/ui
bun run check -p packages/ui
```

If the characterization test doesn't exist and pass before any file is moved, the split has no safety net and should NOT proceed.

## Post-split gate

```bash
# Same characterization test must still pass after the file split
bun test packages/ui
bun run check -p packages/ui
```

## Acceptance criteria

| Check | Expected | Fail action |
|---|---|---|
| Characterization test (pre-split) | Pass | Write/fix the test before splitting |
| Characterization test (post-split) | Pass (unchanged) | Split broke behavior — revert and investigate |
| `bun run check -p packages/ui` | 0 errors | Import paths wrong after split |
| 04's §6 for `ui` | "✅ split ahead of Studio" | R19 didn't update the matrix |

## The characterization test passing BEFORE the split is itself part of the gate.
