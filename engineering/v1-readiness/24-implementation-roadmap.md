# 24 — Dependency-aware implementation roadmap to v1

**Input:** [19-v1-feature-recommendations.md](19-v1-feature-recommendations.md),
[22-v1-readiness-scorecard.md](22-v1-readiness-scorecard.md)

No production source was changed by this assessment. This roadmap is the
handoff for implementation agents.

## Phase 0 — Freeze the evidence baseline (before any code change)

| Task                                                   | Exit check                        |
| ------------------------------------------------------ | --------------------------------- |
| Land the uncommitted R4 tree or record its exact state | `git status` clean enough to hash |
| Run `bun run ci` and record result                     | green or list of known failures   |
| Re-run `bench/run.ts` 5× and record the range          | `bench/results.json` + markdown   |
| Create a v1 release branch/ADR for breaking items      | ADR number assigned               |

## Phase 1 — P0 release blockers (order matters)

```
R-02 CLI binary packaging ─┐
R-01 Elysia stable pin     ├─ independent; parallelize across disjoint files
R-05 CI integrity          ─┘
        ↓
R-03 explicit DB ownership (touches core/data/testing/examples)
        ↓
R-04 coordinated shutdown (depends on R-03 for DB disposal)
```

1. **R-02** — bin/dists + tarball install test. Low risk, immediate adoption win.
2. **R-01** — engine upgrade + full gate + benchmark. Must precede perf work.
3. **R-05** — lint/examples/baseline flags + core-subpath gate.
4. **R-03** — `AppContext.database`, model DB resolution, deprecated shim,
   two-app test. Highest architectural risk; do after R4 has landed.
5. **R-04** — shutdown coordinator + lifecycle test (depends on R-03).

**Phase gate:** all nine scorecard blockers cleared except docs/scaffold;
`bun run ci` green; packed CLI works; two-app test green; shutdown test green.

## Phase 2 — Runtime efficiency (benchmark-gated)

```
R-06 precompute route work ─┐
R-07 reduce allocations     ─┴─ both benchmark-gated, sequential for attribution
```

- For each change: capture baseline → implement → run five benchmark repetitions
  → report range → keep only if no regression and semantics unchanged.
- Guard tests: `pipeline/lifecycle.test.ts`, `routing-depth.test.ts`,
  `permission.test.ts`, `ssr-route-pipeline.test.ts`.
- **Do not** hand schemas to Elysia in this phase; that changes validation
  authority and belongs to a separate ADR (H-6).

**Phase gate:** benchmark results recorded; no unsupported claim in docs.

## Phase 3 — API and DX coherence

```
R-08 DI contract ─→ R-09 API standard + typed seams ─→ R-10 scaffold + docs
        ↓
R-11 testing utilities (verb helpers + shutdown assertions)
```

- R-08/R-09 are documentation and types, not runtime rewrites.
- R-10 must produce a runnable scaffold and reconcile all five drift items.
- R-11 adds additive exports only.

**Phase gate:** fresh scaffold passes `kwiva dev` + `kwiva test`; API reference
generated; query types aligned; example tests use verb helpers.

## Phase 4 — Release polish (P2)

- R-12 ORM v1 scope freeze + rule-7 markers.
- R-13 Bun-first deployment guide + health/shutdown example.
- R-14 benchmark harness promoted to a documented script.

## Phase 5 — v1 release gate

| Check                                             | Owner artifact                             |
| ------------------------------------------------- | ------------------------------------------ |
| Scorecard has zero Blockers                       | [22](22-v1-readiness-scorecard.md) updated |
| Changesets staged per package                     | `.changeset/`                              |
| Version jump decision documented                  | [20](20-breaking-api-recommendations.md)   |
| Migration guide from 0.x                          | `docs/framework/`                          |
| Deferred scope published                          | [21](21-deferred-features.md)              |
| Benchmark numbers recorded with versions/hardware | [23](23-performance-benchmark-plan.md)     |

## Explicit non-goals of this roadmap

- No new package, engine or ADR-gated R3 track.
- No M12 Studio/ui-kit work.
- No decorator/reflection system.
- No multi-runtime portability layer.
- No feature-parity checklist from reference frameworks.

## Risk register

| Risk                                                  | Mitigation                                                  |
| ----------------------------------------------------- | ----------------------------------------------------------- |
| R4 tree changes shape of data/events while R-03 lands | Land R4 first; re-run gates; keep shim                      |
| Benchmark variance hides regressions                  | Five-run ranges, same machine, relative comparison          |
| Engine upgrade changes route registration             | Full functionality suite before/after; no app-facing change |
| Breaking types break examples                         | CI includes examples after R-05                             |
| Scope inflation from reference frameworks             | [21](21-deferred-features.md) is the contract               |

Cross-references: [19](19-v1-feature-recommendations.md),
[22](22-v1-readiness-scorecard.md), [25](25-architectural-decisions.md).
