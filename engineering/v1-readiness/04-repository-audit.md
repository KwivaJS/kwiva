# 04 — Repository reconnaissance and feature classification

**Spec baseline:** [`AGENTS.md`](../../AGENTS.md),
[`docs/r1-r2-r3.md`](../../docs/r1-r2-r3.md),
[`docs/phases/00-master-plan.md`](../../docs/phases/00-master-plan.md)

## Repository shape

| Area           | Finding                                                                                          | Evidence                                        |
| -------------- | ------------------------------------------------------------------------------------------------ | ----------------------------------------------- |
| Workspace      | Root private `kwiva@0.0.0`, Bun ≥1.4, workspaces `packages/*` + `examples/*`                     | `package.json:2-14`                             |
| Root scripts   | `workspace`, `build`, `test`, `typecheck`, `lint`, `ci`                                          | `package.json:15-22`                            |
| Workspace loop | Iterates **only** `packages/`; examples are never built/tested                                   | `scripts/workspace.ts:14-28`                    |
| CI pipeline    | Four stages labelled `typecheck/unit/build/functionality` — **no lint**; labels still say "moon" | `scripts/ci-validate.ts:7-15`                   |
| CI workflow    | Ubuntu + Postgres 16 + Bun 1.4.0; one `bun run ci`; no matrix                                    | `.github/workflows/ci.yml:13-42`                |
| Build          | `bunx tsc` per package + strip compiled tests from `dist`                                        | `build.ts:23-37`                                |
| TS config      | `strict`, `noUncheckedIndexedAccess`, `verbatimModuleSyntax`, `customConditions: ["bun"]`        | `tsconfig.json:2-19`                            |
| Docs           | ~1.1 MB across `docs/`; spec, ADRs, phase plans, feature specs, research                         | directory inventory in §5 of recon              |
| Docset state   | README claims "planning stage"/ADR-0001–0014; actual tree has ADR-0132–0135 and R0–R4 code       | `README.md:21-25` vs `docs/r1-r2-r3.md:731-740` |
| Working tree   | Large uncommitted R4 changes across CLI, core, data, events, testing, examples                   | `git status --short` (2026-12-03)               |
| Benchmarks     | None before this assessment                                                                      | no `bench/`, no perf script/CI job              |

## Gate inventory (`test/functionality/`)

| Gate                         | Enforces                                                                                                                                                                                                        | Note                                               |
| ---------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------- |
| `engine-imports.test.ts`     | Engine ownership map (Elysia→http, Kysely/PGLite/Bun.SQL→data, evlog/Keyv→core, files-sdk→storage, MCP→mcp, clack/leven/change-case/yoctocolors/cli-table3→cli, croner→jobs, pg-boss→jobs-pg-boss, marked→mail) | `:13-61`                                           |
| `graph.test.ts`              | acyclic `@kwivajs/*` graph; core has zero internal deps; nothing depends on CLI; no unused runtime deps (`KNOWN_UNUSED` only `@scalar/types`)                                                                   | `:64-127`                                          |
| `barrel-surface.test.ts`     | 30 entry points, exact exported-symbol snapshot                                                                                                                                                                 | 1,614-line snapshot                                |
| `definex-surface.test.ts`    | exactly 23 public `defineX` factories; forbids six adapter factories                                                                                                                                            | `:9-42`                                            |
| `size-budget.test.ts`        | file ≤400, function ≤80, ratchet baselines                                                                                                                                                                      | baseline: 0 oversize files, 10 baselined functions |
| `folder-convention.test.ts`  | every domain folder has `index.ts`                                                                                                                                                                              | baseline empty                                     |
| `bun-native.test.ts`         | forbids `node:(fs                                                                                                                                                                                               | path                                               | url | os  | crypto)` with 11 exceptions | `:14-29` |
| `bundle-split.test.ts`       | client bundle has lazy entries/chunks, no server specifiers                                                                                                                                                     | `:66-158`                                          |
| `codegen-manifest.test.ts`   | generated route ids ⊆ boot manifest ids                                                                                                                                                                         | `:16-30`                                           |
| `router-matcher.test.ts`     | static-before-dynamic, splat, malformed encoding                                                                                                                                                                | `:58`                                              |
| `ssr-route-pipeline.test.ts` | envelope v2, redirect/notFound, streamed prologue                                                                                                                                                               | `:63-153`                                          |

**Gate weakness:** `barrel-surface.test.ts:168-172`, `size-budget.test.ts:116-150`,
and `folder-convention.test.ts:63-73` auto-write their baseline when it is
missing. Deleting a committed baseline makes the gate regenerate and pass
(R-05).

## Feature classification (with implementation evidence)

Classification key: 1 complete/correct · 2 complete but architecturally weak ·
3 functional but ergonomically poor · 4 partial · 5 experimental · 6 duplicated ·
7 broken · 8 missing · 9 unnecessary.

| Feature                                           | Class | Evidence                                                            |
| ------------------------------------------------- | ----- | ------------------------------------------------------------------- |
| Engine seals + acyclic graph                      | **1** | gates green; `core` has no internal deps                            |
| `defineApp` + filesystem discovery (ADR-0013)     | **2** | `define-app.ts:40-63`, opaque unit seams `:18-35`                   |
| Kernel composition + config loading               | **1** | `kernel.ts:59-108`                                                  |
| Services + `loadService` + ALS                    | **2** | `define-service.ts:69-123`, `context-als.ts`                        |
| Elysia-backed server (`start/stop/handle`)        | **2** | `server.ts:30-66`; engine beta (`:37` manifest)                     |
| Route compilation / controller builder            | **1** | `define-controller.ts`, `builder.ts:118-176`                        |
| Middleware pre-pass, groups, CORS/CSRF/rate-limit | **2** | `before-handle.ts:39-59`, `middleware/`                             |
| Validation (Standard Schema, per-part)            | **2** | `input.ts:28-101`; repeated `splitInput` per request                |
| Response helpers + staged headers                 | **2** | `pipeline/context.ts:77-87,300-318`; `applyHeaders` clones Response |
| Error contract + OpenAPI                          | **1** | `server/mount.ts:26-46`, `server/openapi.ts`                        |
| WebSockets / SSE / streams                        | **1** | `websocket/`, `stream/`                                             |
| Model factory, IR, relations, casts, scopes       | **2** | `define-model.ts:40-102`; frozen IR additive                        |
| Kysely dialects + explicit `configureDatabase`    | **2** | `dialect/kysely.ts:36-114`; ambient singleton `:83-114`             |
| Migrations (runner/generate/introspect/ops)       | **4** | actively expanded in R4 (`data/src/migrations/ops/`, untracked)     |
| Auth (sessions, policies, gates, identity)        | **1** | `auth/src/` domains                                                 |
| Jobs/queues/scheduler/outbox                      | **4** | real in-memory contract; `jobs-pg-boss@0.0.1` adapter               |
| Events bus / listeners / subscribers              | **2** | `events/src/bus/`, ADR-0132; kernel mount seam                      |
| Storage / cache / KV / search / MCP               | **4** | packages at `0.1.0`/`0.0.1`; config-driven adapters                 |
| CLI command system / generators / dev server      | **3** | rich set, but published bin broken and scaffold not runnable        |
| Testing harness                                   | **3** | `withApp`/`createTestClient` real; no verb helpers                  |
| Typed client / Eden / TanStack Query hooks        | **2** | `client/`; browser-safe core subpaths (ADR-012.12)                  |
| SSR pages / layouts / islands / streaming         | **1** | `ui/` domains                                                       |
| Docs/status accuracy                              | **7** | stale README, generator count drift, `-h` documented but not global |
| Benchmark suite                                   | **8** | absent before this assessment; now minimal local harness            |

No feature was classified as unnecessary in the framework itself; the
unnecessary items are in the _deferred_ spec catalogue (M12/cloud/AI), covered
in [21-deferred-features.md](21-deferred-features.md).

## Reconciliation problems to fix before v1

1. Root README and TODO are stale (R-10).
2. `docs/r1-r2-r3.md:478` says 18 generators; `make/registry.ts` has 19 kinds + `make:crud`.
3. ADR numbering registry (`docs/framework/README.md:27-37`) stops at 0131 but ADR-0132–0135 exist.
4. `docs/framework/cli-reference.md:75` documents `-h`; `application/flags.ts` does not parse it globally.
5. `packages/cli/moon.yml` remains after `.moon/` removal.
6. CI omits lint and examples; ratchets self-heal.

Each maps to a prioritized recommendation in
[19-v1-feature-recommendations.md](19-v1-feature-recommendations.md).
