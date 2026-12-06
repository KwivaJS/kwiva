# 22 — v1.0 readiness scorecard

Ratings: **Ready** · **Needs work** · **Blocker**. First assessed 2026-12-03;
updated 2026-12-06 after Phase 0/1 (ADR-0136/0137, `bun run ci`,
`bun run verify:pack`). The R4 working tree remains uncommitted outside the
Phase 0/1/2 commits.

## Architectural readiness

| Dimension                       | Rating         | Evidence / requirement                                                                                |
| ------------------------------- | -------------- | ----------------------------------------------------------------------------------------------------- |
| Clear framework identity        | **Needs work** | Identity is defensible but undocumented at v1 level; [01](01-framework-identity.md)                   |
| Stable package architecture     | **Ready**      | 19 packages, acyclic graph, engine seals, gates green                                                 |
| Consistent public APIs          | **Needs work** | 23 factories gated; `defineConfig` exception and typed seams unresolved (R-09)                        |
| No accidental internal exposure | **Ready**      | `engine-imports.test.ts`, rule 3, Kysely funnel internal only                                         |
| Predictable initialization      | **Needs work** | Three-stage boot still undocumented as one path (R-08); app-owned DB now installed at boot (ADR-0137) |
| Reliable lifecycle              | **Ready**      | `BootedRoot.shutdown()` drains `waitUntil`, disposes kernel, closes DB (ADR-0137)                     |

## Developer experience

| Dimension               | Rating         | Evidence / requirement                                                         |
| ----------------------- | -------------- | ------------------------------------------------------------------------------ |
| Intuitive bootstrap     | **Needs work** | `defineApp`→`createKernel`→`bootAppFromRoot` with no standard path (R-08/R-09) |
| Consistent naming       | **Needs work** | `defineConfig` exception; route id derivation; `ctx.services` misconception    |
| Strong TS inference     | **Needs work** | Factories infer well; empty unit seams + query mismatch (R-09)                 |
| Sensible defaults       | **Ready**      | Conventions, default folders, auto-REST, OpenAPI                               |
| Useful error messages   | **Ready**      | `loadService`/`configureDatabase`/middleware errors are actionable             |
| Clear documentation     | **Blocker**    | Stale README, drifted generator count, `-h` claim, ADR registry gap (R-10)     |
| Easy project creation   | **Blocker**    | `kwiva new` scaffold not runnable (R-10)                                       |
| Straightforward testing | **Needs work** | In-process harness good; no verb helpers (R-11)                                |

## Runtime readiness

| Dimension                 | Rating         | Evidence / requirement                                                                                            |
| ------------------------- | -------------- | ----------------------------------------------------------------------------------------------------------------- |
| Correct request handling  | **Ready**      | Functional suite + examples; benchmark had 0 unexpected statuses                                                  |
| Reliable routing          | **Ready**      | Elysia router + precedence gate; route id collisions avoidable with `name`                                        |
| Predictable middleware    | **Ready**      | Documented ordering and short-circuit semantics                                                                   |
| Safe context isolation    | **Ready**      | `getKysely()` resolves the app-owned handle from the ambient app scope; two apps/two DBs and row isolation tested |
| Resource management       | **Ready**      | Coordinated shutdown in `@kwiva/testing`, CLI dev child and examples                                              |
| Efficient Bun integration | **Needs work** | Bun-native primitives used; dual pipeline bypasses Elysia compiled path (R-06)                                    |
| Graceful termination      | **Ready**      | SIGINT/SIGTERM route through `server.shutdown()`/`booted.shutdown()`                                              |

## Production readiness

| Dimension            | Rating         | Evidence / requirement                                                                                                       |
| -------------------- | -------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| Security review      | **Needs work** | Good primitives; proxy trust, cookie flags, malformed JSON need review (R-16 items)                                          |
| Error handling       | **Ready**      | Single error contract across paths                                                                                           |
| Logging              | **Ready**      | evlog via `@kwiva/core`; no ad-hoc console in runtime                                                                        |
| Config validation    | **Ready**      | 10 sections validated through one seam                                                                                       |
| Database lifecycle   | **Ready**      | App-owned `AppContext.database`; `configureDatabase()` is a documented deprecated shim                                       |
| Resource limits      | **Needs work** | Rate-limit middleware exists; no documented production limits                                                                |
| Dependency stability | **Needs work** | `elysia@2.0.0-beta.30` with signed risk acceptance (ADR-0136): no stable Elysia 2 exists; rc.6/rc.7 break WebSocket upgrades |
| Deployment guidance  | **Needs work** | None (R-13)                                                                                                                  |

## Ecosystem readiness

| Dimension               | Rating         | Evidence / requirement                                                                                              |
| ----------------------- | -------------- | ------------------------------------------------------------------------------------------------------------------- |
| Stable package exports  | **Ready**      | Barrel snapshot gate; 30 entry points                                                                               |
| Installation experience | **Ready**      | All packages ship `src` for the `bun` export; `bun run verify:pack` installs the packed CLI and runs `list`/`about` |
| CLI and scaffolding     | **Needs work** | Packed binary works; `kwiva new` scaffold still not runnable (R-10)                                                 |
| Documentation           | **Blocker**    | R-10 reconciliation                                                                                                 |
| Examples                | **Ready**      | `bun run ci` typechecks and tests all examples that declare scripts                                                 |
| API reference           | **Missing**    | Generated reference proposed (R-09)                                                                                 |
| Migration guidance      | **Missing**    | No v1 migration doc; needed once breaking items land                                                                |
| Contribution standards  | **Ready**      | AGENTS.md + coding standard + 12 gates                                                                              |

## Totals

| Rating     | Count |
| ---------- | ----: |
| Ready      |    19 |
| Needs work |    13 |
| Blocker    |     3 |
| Missing    |     2 |

**Verdict: NOT ready for v1.0.** The remaining three Blockers are all R-10
(documentation and `kwiva new` scaffolding). R-01–R-05 are cleared: R-01 by a
signed risk acceptance (ADR-0136), R-02 by the packed-install proof, R-03/R-04
by ADR-0137 and its tests, R-05 by repo-wide lint + examples in CI.

## Minimum credible v1 release gate

1. `bun run ci` green, including lint, examples and functionality — **yes**
   (Phase 0/1/2 work committed; the pre-existing R4 tree is still uncommitted).
2. Packed CLI tarball installs and runs — **yes** (`bun run verify:pack`).
3. Coordinated shutdown test passes — **yes** (`shutdown.test.ts`, dev entry).
4. Two apps with different databases boot in one process — **yes**, including
   row-level isolation.
5. No beta engine pin or signed risk acceptance — **yes**, ADR-0136 (no stable
   Elysia 2 exists; rc.6/rc.7 break WebSocket upgrades on Bun 1.4).
6. Fresh `kwiva new` app starts and tests pass — **open (R-10)**.
7. Docset index, README, CLI reference and ADR registry reconcile — ADR
   registry reconciled; the rest remain **open (R-10)**.
8. Benchmark re-run and recorded with versions/hardware; no unsupported claim —
   **yes** (`phase0-baseline.md`, `bench/results*.json`, Phase 2 artifacts).

Cross-references: [19-v1-feature-recommendations.md](19-v1-feature-recommendations.md),
[24-implementation-roadmap.md](24-implementation-roadmap.md).
