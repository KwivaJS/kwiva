# Integration checklist (Wave 1)

> Executed by the integrator after Agents H, K and D report.

## 1. Review

- [ ] Read each agent's report against its wave spec.
- [ ] Check `git status --short` for edits outside the agent's owned path.
- [ ] Check no existing test was deleted or weakened.
- [ ] Check no new dependency and no engine type in a public signature.
- [ ] Check files ≤400 lines and functions ≤80 lines (the size-budget gate will also catch it).

## 2. Cross-package reconciliation

- [ ] Export the new core modules from the intended subpath (or keep them internal).
- [ ] Update `packages/*/package.json` only if the integrator decides a dependency changed (e.g. removing Elysia).
- [ ] Update barrels and the barrel-surface snapshot:
      `bun test test/functionality/barrel-surface.test.ts` → regenerate snapshot deliberately, reviewing every addition/removal.
- [ ] Update `test/functionality/size-budget.baseline.json` only if a file legitimately grew (never to hide a regression).
- [ ] Update `folder-convention.baseline.json` if new folders were added correctly.
- [ ] Update `function-budget.baseline.json` only with justification.

## 3. Gate

```bash
bun run ci
```

- [ ] typecheck
- [ ] lint
- [ ] unit tests
- [ ] examples
- [ ] build
- [ ] functionality

Any failure is fixed before proceeding; no agent's work is merged on top of red.

## 4. Benchmark

- [ ] Re-run the cross-framework harness on an idle machine.
- [ ] Record the new table in `06-performance/benchmark-design.md`.
- [ ] Compare with the Wave 0 baseline; record regressions and gains.
- [ ] Update `06-performance/bottleneck-analysis.md` with what changed.

## 5. Documentation

- [ ] Update `11-implementation/README.md` status.
- [ ] Update `01-current-state/technical-debt.md` (closed / new items).
- [ ] If a decision was reversed, update `10-decisions/architectural-decisions.md`.

## 6. Report

Write `11-implementation/wave-1-report.md`:

```
Agents:            H / K / D
Files changed:     ...
Public API:        ...
Gate:              pass/fail
Benchmark:         before -> after
Debt closed:       ...
New debt:          ...
Next wave:         ...
```
