# Kwiva Ground-Up v2

> A fresh, independent architectural pass over the Kwiva framework: what it is
> today, what it should become, and how to get there. This pass deliberately does
> not build on `docs/ground-up/`: every conclusion here is re-derived from source,
> manifests, measurements, or external documentation.

## Evidence legend

| Tag                | Meaning                                                                                     |
| ------------------ | ------------------------------------------------------------------------------------------- |
| **Verified**       | Checked directly in this repository: source, manifest, git state, or a command run locally. |
| **Measured**       | Produced by the local benchmark harness.                                                    |
| **External**       | From official documentation or published framework material; version recorded.              |
| **Analysis**       | Our inference or design judgement, not a claim about someone's implementation.              |
| **Recommendation** | A proposed decision for Kwiva.                                                              |
| **Assumption**     | Believed true but not verified; must be checked before it drives work.                      |
| **Open question**  | A decision that cannot be made with available evidence.                                     |

## Baseline snapshot (Verified, 2026-12-15)

- 18 packages under `packages/`, 1,160 TypeScript/TSX source files, 119,435 lines
  (counts exclude `dist/`, `node_modules/`, and generated `.tmp-*` / `tmp-bundle-split-*`
  fixture directories).
- 265 test / type-test files inside packages; 14 functionality tests under `test/functionality/`.
- Bun 1.4.0, TypeScript 6.0.3, root config is `strict` + `noUncheckedIndexedAccess`
  - `verbatimModuleSyntax` + `isolatedModules`.
- `bun run typecheck` is green for all 18 packages.
- The working tree is dirty and actively changing (shared with another session),
  so every document records the date it was verified.

## Structure

```
docs/ground-up-v2/
  01-current-state/          What the working tree actually does, with file:line evidence
  02-research/               Independent study of reference frameworks
  03-greenfield-architecture/ The framework designed from first principles
  04-public-api/             Developer-facing API and TypeScript inference strategy
  05-infrastructure/         ORM, database, validation, auth, cache, events, storage, testing
  06-performance/            Measured baselines, budgets, bottleneck analysis
  07-greenfield-blueprint/   Repository/package/engine blueprint and implementation sequence
  08-current-vs-greenfield/  Per-subsystem retain/refactor/redesign/replace/remove/defer
  09-v1-readiness/           Scope, scorecard, roadmap, release criteria
  10-decisions/              Decisions, trade-offs, risks, open questions
  12-e2e-types/              Full-chain type inference strategy and implementation plan
```

## Status

Written incrementally. A document exists only when its content is verified or
explicitly marked as analysis. Numbers produced by local benchmarks are
environment-limited and labelled as such.
