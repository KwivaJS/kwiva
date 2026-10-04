# Phase 2 Verification Gate

Run after R7–R11 are committed.

## Commands

```bash
# 1. Typecheck
bun run check

# 2. Affected package tests
bun test packages/react packages/http

# 3. React engine type leak: no raw @tanstack types in emitted .d.ts
tsc --emitDeclarationOnly -p packages/react
# Inspect: no @tanstack/react-query or @tanstack/react-router types in return signatures

# 4. Example app type resolution without direct @tanstack deps
cd examples/01-todo-app && bun install --dry-run --frozen-lockfile
# If R7 landed correctly: @tanstack/react-query can be removed from example's package.json

# 5. defineX parity test
bun test test/functionality/definex-parity.test.ts
# Asserts every ADR-0019 row has a real export + make:* generator (or is expected-fail for stubs)
```

## Acceptance criteria

| Check | Expected | Fail action |
|---|---|---|
| `bun run check` | 0 errors | Fix type errors |
| `bun test packages/react packages/http` | All pass | Fix test failures |
| `tsc --emitDeclarationOnly -p packages/react` | No raw tanstack types | QueryClient still leaking — review R7 |
| `definex-parity.test.ts` | Pass (or only expected stub failures) | Missing defineX or make:* registration |
| Example app dry-run | Lockfile resolves | R5's conditional dep cleanup didn't work |

## New tests introduced

| Test | Batch | Closes |
|---|---|---|
| `define-task.test.ts` | R8 | New feature TDD |
| `define-policy.test.ts` | R9 | New feature TDD |
| `define-module.test.ts` | R10 | New feature (prototype) TDD |
| `definex-parity.test.ts` | R11 | F-DX-07 — completeness against ADR-0019 |
