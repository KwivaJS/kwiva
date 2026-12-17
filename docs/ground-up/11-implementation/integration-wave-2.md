# Integration checklist (Wave 2)

> Executed by the integrator after Agents K2, H2 and D2 report.

## 1. Ownership audit

- [ ] Extract the pre-Wave-2 archive diff against the current tree.
- [ ] Confirm only `packages/core`, `packages/http`, `packages/data` changed by the wave.
- [ ] Confirm any other package changes are external (record them, never revert).

## 2. Review

- [ ] Each report matches `wave-2.md`.
- [ ] No existing test deleted or weakened.
- [ ] No new dependency; no engine type in public signatures.
- [ ] File and function budgets pass.

## 3. Cross-package reconciliation

- [ ] `package.json` subpath for `@kwivajs/core/kernel` added if `kernel.ts` exists.
- [ ] Barrels updated and `barrel-surface.snapshot.json` regenerated deliberately.
- [ ] Size/function/folder baselines updated only with justification.
- [ ] `docs/framework/api-reference.md` regenerated.
- [ ] Examples typecheck if a public API changed.

## 4. Gate

```bash
bun run ci
```

## 5. Benchmarks (median of 3)

- [ ] ping ≤1.5× Bun
- [ ] param ≤2.0× Bun
- [ ] mw3 ≤1.8× Bun
- [ ] json no regression vs Wave 1 (1.67×)
- [ ] startup recorded

## 6. Report

Write `wave-2-report.md` with the same structure as `wave-1-report.md`, and update
`01-current-state/technical-debt.md` and `06-performance/benchmark-design.md`.
