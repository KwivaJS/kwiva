# 22 — v1.0 readiness scorecard

Ratings: **Ready** · **Needs work** · **Blocker**. First assessed 2026-12-03;
updated 2026-12-08 after Phase 5 (ORM scope freeze, Bun-first deployment
guide, promoted benchmark harness, migration guide, ratified version jump).
The R4 working tree remains uncommitted outside the Phase 0/1/2/3/4/5 commits.

## Architectural readiness

| Dimension                       | Rating         | Evidence / requirement                                                                |
| ------------------------------- | -------------- | ------------------------------------------------------------------------------------- |
| Clear framework identity        | **Needs work** | Identity is defensible but undocumented at v1 level; [01](01-framework-identity.md)   |
| Stable package architecture     | **Ready**      | 19 packages, acyclic graph, engine seals, gates green                                 |
| Consistent public APIs          | **Ready**      | 23 factories gated; ADR-0009 admission test + generated `api-reference.md` (ADR-0139) |
| No accidental internal exposure | **Ready**      | `engine-imports.test.ts`, rule 3, Kysely funnel internal only                         |
| Predictable initialization      | **Ready**      | Boot singletons + resolvers documented; app-owned DB at boot (ADR-0137/0138)          |
| Reliable lifecycle              | **Ready**      | `BootedRoot.shutdown()` drains `waitUntil`, disposes kernel, closes DB (ADR-0137)     |

## Developer experience

| Dimension               | Rating    | Evidence / requirement                                                          |
| ----------------------- | --------- | ------------------------------------------------------------------------------- |
| Intuitive bootstrap     | **Ready** | `defineApp`→`createKernel`→`bootAppFromRoot` documented; `startApp` in scaffold |
| Consistent naming       | **Ready** | `defineConfig`/`defineContract` exceptions and no-`ctx.services` spelled out    |
| Strong TS inference     | **Ready** | Non-empty unit seams; `QueryValues`; `ctx.html` (ADR-0139)                      |
| Sensible defaults       | **Ready** | Conventions, default folders, auto-REST, OpenAPI                                |
| Useful error messages   | **Ready** | `loadService`/`configureDatabase`/middleware errors are actionable              |
| Clear documentation     | **Ready** | README, docset index, CLI reference and ADR registry reconciled                 |
| Easy project creation   | **Ready** | `kwiva new` installs, tests and serves from packed tarballs (`verify:scaffold`) |
| Straightforward testing | **Ready** | `withApp` verb helpers, nesting reuse and shutdown-order assertions             |

## Runtime readiness

| Dimension                 | Rating         | Evidence / requirement                                                                                            |
| ------------------------- | -------------- | ----------------------------------------------------------------------------------------------------------------- |
| Correct request handling  | **Ready**      | Functional suite + examples; benchmark had 0 unexpected statuses                                                  |
| Reliable routing          | **Ready**      | Elysia router + precedence gate; route id collisions avoidable with `name`                                        |
| Predictable middleware    | **Ready**      | Documented ordering and short-circuit semantics                                                                   |
| Safe context isolation    | **Ready**      | `getKysely()` resolves the app-owned handle from the ambient app scope; two apps/two DBs and row isolation tested |
| Resource management       | **Ready**      | Coordinated shutdown in `@kwivajs/testing`, CLI dev child and examples                                            |
| Efficient Bun integration | **Needs work** | Bun-native primitives used; dual pipeline bypasses Elysia compiled path (R-06)                                    |
| Graceful termination      | **Ready**      | SIGINT/SIGTERM route through `server.shutdown()`/`booted.shutdown()`                                              |

## Production readiness

| Dimension            | Rating         | Evidence / requirement                                                                                                       |
| -------------------- | -------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| Security review      | **Needs work** | Good primitives; proxy trust, cookie flags, malformed JSON need review (R-16 items)                                          |
| Error handling       | **Ready**      | Single error contract across paths                                                                                           |
| Logging              | **Ready**      | evlog via `@kwivajs/core`; no ad-hoc console in runtime                                                                      |
| Config validation    | **Ready**      | 10 sections validated through one seam                                                                                       |
| Database lifecycle   | **Ready**      | App-owned `AppContext.database`; `configureDatabase()` is a documented deprecated shim                                       |
| Resource limits      | **Needs work** | Rate-limit middleware exists; no documented production limits                                                                |
| Dependency stability | **Needs work** | `elysia@2.0.0-beta.30` with signed risk acceptance (ADR-0136): no stable Elysia 2 exists; rc.6/rc.7 break WebSocket upgrades |
| Deployment guidance  | **Ready**      | `docs/framework/deployment.md`; health controller + SIGTERM drain in helpdesk example (R-13)                                 |

## Ecosystem readiness

| Dimension               | Rating    | Evidence / requirement                                                                                              |
| ----------------------- | --------- | ------------------------------------------------------------------------------------------------------------------- |
| Stable package exports  | **Ready** | Barrel snapshot gate; 30 entry points                                                                               |
| Installation experience | **Ready** | All packages ship `src` for the `bun` export; `bun run verify:pack` installs the packed CLI and runs `list`/`about` |
| CLI and scaffolding     | **Ready** | Packed binary, global `-h`, 19 generators + `make:crud`, runnable scaffold                                          |
| Documentation           | **Ready** | README, CLI reference, project structure, ADR registry + DI doc reconciled                                          |
| Examples                | **Ready** | `bun run ci` typechecks and tests all examples that declare scripts                                                 |
| API reference           | **Ready** | Generated `docs/framework/api-reference.md` with a drift gate                                                       |
| Migration guidance      | **Ready** | `docs/framework/migration-guide.md` covers B-1/B-2/B-3/B-4/B-6 and the scaffold/CLI changes                         |
| Contribution standards  | **Ready** | AGENTS.md + coding standard + 12 gates                                                                              |

## Totals

| Rating     | Count |
| ---------- | ----: |
| Ready      |    33 |
| Needs work |     4 |
| Blocker    |     0 |
| Missing    |     0 |

**Verdict: ready for v1.0.** R-01–R-15 are cleared or deliberately deferred
under the published scope: R-01 by a signed risk acceptance (ADR-0136), R-02
by the packed-install proof, R-03/R-04 by ADR-0137 and its tests, R-05 by
repo-wide lint + examples in CI, R-08/R-09 by ADR-0138/0139 and the generated
reference, R-10 by `verify:scaffold`, R-11 by verb helpers plus shutdown-order
assertions, R-12 by the frozen ORM scope, R-13 by the deployment guide, R-14
by the promoted `bun run bench` harness, and R-15 by the published deferred
scope. The four remaining "Needs work" rows are 1.x improvements, not v1
blockers (Bun pipeline integration, production limit presets, proxy/cookie
review, and the Elysia beta pin under ADR-0136).

## Minimum credible v1 release gate

1. `bun run ci` green, including lint, examples and functionality — **yes**
   (Phase 0/1/2 work committed; the pre-existing R4 tree is still uncommitted).
2. Packed CLI tarball installs and runs — **yes** (`bun run verify:pack`).
3. Coordinated shutdown test passes — **yes** (`shutdown.test.ts`, dev entry).
4. Two apps with different databases boot in one process — **yes**, including
   row-level isolation.
5. No beta engine pin or signed risk acceptance — **yes**, ADR-0136 (no stable
   Elysia 2 exists; rc.6/rc.7 break WebSocket upgrades on Bun 1.4).
6. Fresh `kwiva new` app starts and tests pass — **yes** (`bun run
verify:scaffold`: pack, install, typecheck, test, boot `kwiva dev` and
   `bootstrap/server.ts`, `GET /`).
7. Docset index, README, CLI reference and ADR registry reconcile — **yes**
   (docset index adds API reference + DI, README updated, CLI reference aligns
   `-h`/19 generators/scaffold, ADR registry through ADR-0139).
8. Benchmark re-run and recorded with versions/hardware; no unsupported claim —
   **yes** (`phase0-baseline.md`, `bench/results*.json`, Phase 2 artifacts,
   `bun run bench` documented in `23-performance-benchmark-plan.md`).
9. Version jump, migration guide and deferred scope published — **yes**
   (ratified 1.0.0 decision in [20], `docs/framework/migration-guide.md`,
   [21] linked from the docset index).

Cross-references: [19-v1-feature-recommendations.md](19-v1-feature-recommendations.md),
[24-implementation-roadmap.md](24-implementation-roadmap.md).
