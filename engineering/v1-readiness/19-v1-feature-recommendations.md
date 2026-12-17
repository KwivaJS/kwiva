# 19 — v1 feature recommendations (full records)

This is the canonical list of substantial recommendations. Other documents
reference these IDs. Format follows the master prompt exactly.

---

## R-01 — Resolve the beta engine pin before v1

**Recommendation:** Replace `elysia@2.0.0-beta.30` with a stable Elysia release, or record a signed risk acceptance and an upgrade plan before 1.0.

**Category:** Release integrity / HTTP engine.

**Current implementation:** `@kwivajs/http` imports Elysia for routing, server, WS and OpenAPI; the manifest pins a beta.

**Evidence:** `packages/http/package.json:37` (`"elysia": "2.0.0-beta.30"`); `packages/http/src/server/server.ts:7,31,44,58`; Elysia's public site announces Elysia 2 as current (`https://elysiajs.com/`).

**Problem:** A 1.0 framework whose core HTTP engine is a beta carries API-breaking and supply risk outside Kwiva's control.

**Impact on developers:** Apps can break on a transitive upgrade; maintainers cannot promise a stable contract for route registration.

**Architectural implications:** None to the sealed-engine design; only version policy. Upgrade must keep `engine-imports.test.ts` owner map intact.

**Reference framework inspiration:** Elysia itself — its docs describe Elysia 2 as production-ready; Kwiva should depend on that, not its beta.

**Proposed Kwiva approach:** Upgrade to the stable 2.x line in a dedicated batch; run full functionality suite + benchmark; if no stable release is usable, document the pin with a named owner, an upgrade trigger and a fallback plan in `docs/framework/04-stack-decision.md`.

**Performance implications:** Re-measure; do not assume parity across beta→stable.

**Type-safety implications:** Elysia types are hidden behind Kwiva-owned return types (coding standard rule 3); verify emitted `.d.ts` after upgrade.

**Developer experience benefits:** Credible stability story.

**Breaking changes:** None intended; possible route-registration differences to adapt internally.

**Implementation complexity:** Low-medium (upgrade + full verification).

**Priority:** P0.

**v1.0 requirement:** Yes.

**Acceptance criteria:** No beta dependency in `@kwivajs/http` manifest, or signed risk acceptance recorded; `bun run ci` green; benchmark re-run against same harness.

---

## R-02 — Fix the published CLI binary

**Recommendation:** Make the npm-published `@kwivajs/cli` binary executable from a clean install.

**Category:** Release integrity / tooling.

**Current implementation:** `bin/kwiva` imports source; package `files` publishes only `dist` and `bin`.

**Evidence:** `packages/cli/package.json:15-18` (`files: ["dist","bin"]`), `:25-27` (`bin.kwiva`); `packages/cli/bin/kwiva:2` (`import { main } from "../src/commands/index.ts"`); `binary.test.ts:6-21` tests only the in-repo binary.

**Problem:** `npm i -g @kwivajs/cli` installs a binary that cannot resolve its entry module.

**Impact on developers:** The documented install path fails before any framework feature is used.

**Architectural implications:** Keep the CLI as a graph sink; no new package.

**Reference framework inspiration:** Laravel Artisan / AdonisJS Ace / Nest CLI — a single reliable global binary is table stakes.

**Proposed Kwiva approach:** Point `bin/kwiva` at `../dist/index.js` (or publish `src` deliberately); add a CI test that packs the tarball, installs into a temp directory and runs `kwiva --version`, `kwiva list`, `kwiva help make:model`.

**Performance implications:** None.

**Type-safety implications:** None.

**Developer experience benefits:** Installation actually works.

**Breaking changes:** None.

**Implementation complexity:** Low.

**Priority:** P0.

**v1.0 requirement:** Yes.

**Acceptance criteria:** Tarball-install smoke test passes in CI on a clean temp directory.

---

## R-03 — Replace ambient database state with app-owned handles

**Recommendation:** Remove the process-global Kysely instance and make database ownership explicit on the application context.

**Category:** Data architecture / correctness.

**Current implementation:** `configureDatabase()` writes module-level `ambient`/`ambientConfig`; `getKysely()` throws when unconfigured; `closeDatabase()` clears globals.

**Evidence:** `packages/data/src/dialect/kysely.ts:83-114`; `core/src/context/context.ts:5-8` promises "data adds `db`, `tenant`" but `AppContext` (`:26-35`) has no db field.

**Problem:** Two apps in one process share one database; violates AGENTS.md's "avoid global mutable application state" and "explicit database initialization".

**Impact on developers:** Test order dependence; multi-tenant/multi-app hosts cannot isolate data.

**Architectural implications:** Data becomes an injected concern via a structural seam in core; keeps graph acyclic.

**Reference framework inspiration:** Laravel container-managed DB, AdonisJS application-owned Lucid manager — expressed without reflection.

**Proposed Kwiva approach:** `AppContext.database?: DatabaseSeam`; boot creates the handle from config; models/resolve the DB from ambient app context like `loadService`; keep `configureDatabase()` as a compatibility shim marked deprecated.

**Performance implications:** None; pooling config already at `:68-81`.

**Type-safety implications:** Typed `DatabaseSeam` replaces untyped global.

**Developer experience benefits:** Explicit, inspectable ownership; predictable tests.

**Breaking changes:** Internal for most apps; shim preserves existing calls.

**Implementation complexity:** Medium.

**Priority:** P0.

**v1.0 requirement:** Yes.

**Acceptance criteria:** Two apps with different databases boot in one process; no module-level `ambient` in runtime source; existing example tests pass.

---

## R-04 — Coordinated graceful shutdown

**Recommendation:** Introduce one shutdown coordinator that drains pending work, disposes the kernel and stops the server in a defined order.

**Category:** Runtime reliability.

**Current implementation:** `drainWaitUntil` exists but is uncalled; kernel disposers run reverse-order; `AppServer.stop()` calls `elysia.stop()`.

**Evidence:** `http/src/pipeline/context.ts:344-351` (helper, no callers); `core/src/app/kernel.ts:102-106`; `http/src/server/server.ts:51-56`.

**Problem:** SIGTERM can drop `waitUntil` jobs, queued listeners, outbox records and open connections.

**Impact on developers:** Lost background work in production; flaky deployment drains.

**Architectural implications:** Owner is the boot seam (`bootAppFromRoot`/CLI supervisor), not the engine.

**Reference framework inspiration:** NestJS lifecycle hooks, Nitro's task/plugin lifecycle, AdonisJS application termination.

**Proposed Kwiva approach:** `app.shutdown()`: drain waitUntil → stop accepting requests → drain queue/outbox → dispose kernel (reverse) → stop server → close DB; wire SIGINT/SIGTERM in CLI dev/production; add a lifecycle test.

**Performance implications:** Shutdown only; no request-path cost.

**Type-safety implications:** None.

**Developer experience benefits:** Reliable deploys and tests.

**Breaking changes:** Additive.

**Implementation complexity:** Medium.

**Priority:** P0.

**v1.0 requirement:** Yes.

**Acceptance criteria:** Lifecycle test asserts ordering and that a pending `waitUntil` task completes before shutdown resolves.

---

## R-05 — Restore CI integrity

**Recommendation:** Make `bun run ci` cover lint and examples, and stop ratchet gates from self-healing.

**Category:** Quality gate / release integrity.

**Current implementation:** Four-stage CI script with no lint; workspace loop scans `packages/` only; three functionality tests auto-write baselines when missing.

**Evidence:** `scripts/ci-validate.ts:7-15`; `scripts/workspace.ts:14-28`; `barrel-surface.test.ts:168-172`, `size-budget.test.ts:116-150`, `folder-convention.test.ts:63-73`.

**Problem:** Broken examples and lint errors can merge; deleting a baseline disables a gate.

**Impact on developers:** False confidence in green CI.

**Architectural implications:** Gate only; no package graph changes. Also add a browser-import gate for `@kwivajs/core` root (ADR-012.12).

**Reference framework inspiration:** Nitro v3's explicitness over implicit behavior; standard CI practice.

**Proposed Kwiva approach:** Add lint stage; include examples (dedicated job); require `--update-baselines` to regenerate; add core-subpath import gate; remove stale "moon" labels and `packages/cli/moon.yml`.

**Performance implications:** Slower CI; acceptable.

**Type-safety implications:** Browser-import gate prevents runtime-only breakage.

**Developer experience benefits:** Trustworthy pre-merge signal.

**Breaking changes:** Contributors must update baselines explicitly.

**Implementation complexity:** Low.

**Priority:** P0.

**v1.0 requirement:** Yes.

**Acceptance criteria:** CI fails on lint error, example test failure, deleted baseline and browser-reachable core root import.

---

## R-06 — Precompute route-level pipeline work at boot

**Recommendation:** Compile middleware chains, parsed schemas and resolver lists once per route at boot instead of per request.

**Category:** HTTP runtime performance.

**Current implementation:** `compileBeforeHandle` builds per-route closures at boot, but `splitInput`, middleware loop and resolver list are still interpreted per request.

**Evidence:** `http/src/pipeline/before-handle.ts:39-72,125-166`; `pipeline/input.ts:33`; `pipeline/context.ts:190-220`; `server/mount.ts:93-95`.

**Problem:** Repeated introspection and sequential await loops add avoidable per-request work; Elysia's compiled path is bypassed.

**Impact on developers:** Lower overhead without API change; users keep the same pipeline semantics.

**Architectural implications:** Route definition gains a compiled companion structure; no engine leaks.

**Reference framework inspiration:** Elysia's compile-time route metadata/macros and Hono's prebuilt RegExpRouter.

**Proposed Kwiva approach:** During `bootApp`, resolve `splitInput` → per-part validators, freeze middleware arrays and resolver arrays on the route's compiled hook. Keep ordering: middleware → bindings → authorize → hooks → resolvers → handler.

**Performance implications:** Hypotheses H-3/H-5/H-7; verify with five-run benchmark, report ranges.

**Type-safety implications:** Compiled structure is internal, Kwiva-owned types.

**Developer experience benefits:** No visible API change; faster runtime.

**Breaking changes:** None.

**Implementation complexity:** Medium.

**Priority:** P1.

**v1.0 requirement:** Important, not blocking if deferred with a documented perf note.

**Acceptance criteria:** `lifecycle.test.ts`, `routing-depth.test.ts`, `permission.test.ts` unchanged and green; benchmark shows no regression and measurable improvement in validation/middleware cases.

---

## R-07 — Reduce per-request allocations in context construction

**Recommendation:** Remove placeholder allocations and memoize header/cookie parsing per request.

**Category:** HTTP runtime performance / context.

**Current implementation:** `createContext` allocates `new Response()` and a UUID per request; `buildCtx` copies all headers, parses cookies, builds `Set` and ~10 closures; `rawInputOf` and `validateInput` re-read headers/cookies.

**Evidence:** `core/src/context/context.ts:99-108`; `http/src/pipeline/context.ts:223-236,268-334`; `pipeline/input.ts:56-67`; `applyHeaders` clones Response at `context.ts:77-87`.

**Problem:** Unnecessary allocations and repeated string parsing on the hot path.

**Impact on developers:** Better latency/memory with identical API.

**Architectural implications:** Context stays a plain object; no proxy/class redesign.

**Reference framework inspiration:** Hono's lean context, Elysia's low-allocation handler path.

**Proposed Kwiva approach:** Drop unused `response` placeholder or make it lazy; memoize `headersRecord`/`parseCookies` results on the Elysia ctx stash; avoid Response cloning by staging headers before construction where possible; keep `kwiva.ctx` symbol seam.

**Performance implications:** H-1/H-2/H-4; measure before/after.

**Type-safety implications:** None.

**Developer experience benefits:** Faster, predictable latency.

**Breaking changes:** None (unless `ctx.response` is public and relied upon — verify barrel/docs).

**Implementation complexity:** Medium.

**Priority:** P1.

**v1.0 requirement:** Important; can be a fast-follow minor if v1 must ship first.

**Acceptance criteria:** All pipeline tests green; benchmark no regression; allocation count reduced (verified by sampling or code review).

---

## R-08 — Decide the DI model explicitly

**Recommendation:** Formalize Kwiva's composition model as explicit boot singletons + per-request resolvers; do not add a reflective container for v1.

**Category:** Application architecture.

**Current implementation:** `defineService` factory bag, WeakMap name binding, ALS `loadService`, `AppContext.resolve` per request.

**Evidence:** `core/src/app/define-service.ts:15-123`; `context.ts:26-35`; `kernel.ts:83-94`; `before-handle.ts:62-72`.

**Problem:** Container-like vocabulary without container semantics invites false expectations and questions (`ctx.services` does not exist — found during benchmarking).

**Impact on developers:** Clear mental model, faster onboarding.

**Architectural implications:** Keeps core dependency-free; avoids reflection and metadata.

**Reference framework inspiration:** AdonisJS's "no DI container to configure" + Laravel container semantics (explicit overrides) without magic.

**Proposed Kwiva approach:** Publish a DI contract; give unit seams structural types; document cycles as non-feature; test boot override and resolver examples.

**Performance implications:** None.

**Type-safety implications:** `ServicesOf<F>` inference retained; tighten default bag.

**Developer experience benefits:** One documented answer to injection questions.

**Breaking changes:** None if docs/types only.

**Implementation complexity:** Low.

**Priority:** P1.

**v1.0 requirement:** Yes (as documentation + typed seams).

**Acceptance criteria:** DI section in framework docs; typed `AppDefinition` seams; example demonstrating override + resolver; no new engine.

---

## R-09 — Publish a public API standard and generated reference

**Recommendation:** Define when a construct gets a `defineX` factory; generate an API index from the barrel snapshot; fix typed seams and query typing.

**Category:** Public API / type system.

**Current implementation:** 23 allowlisted factories, exact-match gate, opaque `AppDefinition` unit interfaces, inconsistent `query` types.

**Evidence:** `definex-surface.test.ts:9-42`; `define-app.ts:18-35`; `pipeline/context.ts:24-60,283`; coding standard rules 5–8.

**Problem:** No single reference for factory arguments; empty interfaces accept anything; `ctx.services` misconception; query types disagree with runtime.

**Impact on developers:** Poor autocomplete, guesswork, silent mistyping of multi-value query params.

**Architectural implications:** Rule: factory requires app-facing declaration + runtime semantics + `make:*` + default folder; otherwise use a type or `configureX`.

**Reference framework inspiration:** Laravel's predictable file/factory conventions; NestJS's explicit provider contracts; Elysia's single-source type inference.

**Proposed Kwiva approach:** `docs/framework/api-reference.md` generated from `barrel-surface.snapshot.json`; structural unit seams; align query type; add `ctx.html`; document `defineContract` as plain module and `defineConfig` exception.

**Performance implications:** None.

**Type-safety implications:** Stronger `defineApp`, consistent query typing.

**Developer experience benefits:** Discoverability and inference.

**Breaking changes:** Query type widening may affect strict consumers — document as type-level change.

**Implementation complexity:** Medium.

**Priority:** P1.

**v1.0 requirement:** Yes (standard + reference), query alignment can be P2 if risky.

**Acceptance criteria:** Generated reference exists; unit seams non-empty; no `as Record<string,string>` cast on query; `ctx.services` documented correctly.

---

## R-10 — Make the CLI adoption path runnable and truthful

**Recommendation:** Make `kwiva new` produce a runnable app and reconcile CLI docs with code.

**Category:** Developer experience / tooling.

**Current implementation:** `kwiva new` writes partial scaffold; `-h` documented but not globally parsed; generator count drift; generated tests tautological.

**Evidence:** `cli/commands/app.ts:284-330`; `application/flags.ts:104-124`; `docs/framework/cli-reference.md:75`; `docs/r1-r2-r3.md:478`; `make/run.ts:92-96`; `make/registry.ts:4-23`.

**Problem:** A new developer cannot go from install to running app without manual fixes; docs mislead.

**Impact on developers:** Highest-friction first-five-minutes problem.

**Architectural implications:** Tooling only; keep command registry as-is.

**Reference framework inspiration:** `laravel new`, `nest new`, `bun create elysia` — scaffold that runs immediately.

**Proposed Kwiva approach:** Add deps, `bootstrap/server.ts`, `tsconfig.json`, README, first passing test; implement `-h` or remove claim; fix counts; replace tautological test; remove stale moon.yml.

**Performance implications:** None.

**Type-safety implications:** Generated app must typecheck.

**Developer experience benefits:** Immediate success path.

**Breaking changes:** None.

**Implementation complexity:** Medium.

**Priority:** P1.

**v1.0 requirement:** Yes.

**Acceptance criteria:** Fresh scaffold installs, starts, and passes `kwiva test` with no edits.

---

## R-11 — First-class testing utilities

**Recommendation:** Add HTTP verb helpers, composition-friendly `withApp`, DB wrapper and shutdown test seam.

**Category:** Testing.

**Current implementation:** `withApp` + `createTestClient` + fakes; no verb helpers; nested throws; no shutdown test.

**Evidence:** `testing/src/harness/with-app.ts:29-139`; `create-test-client.ts:26-53`; `index.ts:9-38`.

**Problem:** Common HTTP tests require manual Request construction; lifecycle regressions undetectable.

**Impact on developers:** Slower tests, weaker confidence.

**Architectural implications:** Additive exports only; no port opening.

**Reference framework inspiration:** Laravel HTTP tests, NestJS testing module overrides, Hono's `app.request`.

**Proposed Kwiva approach:** `http.get/post/...` on WithAppContext; isolated nesting option; `withDatabase`; snapshot helper; shutdown ordering test.

**Performance implications:** None.

**Type-safety implications:** Typed helper responses.

**Developer experience benefits:** Assertions in one line.

**Breaking changes:** None.

**Implementation complexity:** Low-medium.

**Priority:** P1 (helpers/shutdown), P2 (DB wrapper/snapshot).

**v1.0 requirement:** Helpers and shutdown test yes.

**Acceptance criteria:** Example app tests use verb helpers; shutdown ordering asserted.

---

## R-12 — Freeze the v1 ORM scope

**Recommendation:** Declare the current model/query feature set as the v1 contract; defer new relation depths, dialects and whereHas scope injection.

**Category:** Data platform scope.

**Current implementation:** defineModel + relations/casts/scopes + whereHas/withCount + migrations, with documented limitations.

**Evidence:** `data/src/model/define-model.ts:40-102`; decision log 12.14–12.17 in `docs/r1-r2-r3.md:689-704`.

**Problem:** Without a freeze, "ORM completeness" becomes an unbounded v1 task.

**Impact on developers:** Predictable release scope.

**Architectural implications:** Frozen additive IR preserved; runtime-only features stay runtime-only.

**Reference framework inspiration:** AdonisJS Lucid's practical scope; Eloquent as inspiration, not template.

**Proposed Kwiva approach:** Add a v1 scope section to `docs/framework/10-database.md`; freeze cross-package types with rule-7 markers; document known limitations as intentional.

**Performance implications:** None.

**Type-safety implications:** Stable public type surface.

**Developer experience benefits:** Clear expectations.

**Breaking changes:** None.

**Implementation complexity:** Low.

**Priority:** P2.

**v1.0 requirement:** Helpful, not blocking.

**Acceptance criteria:** Scope documented; limitations listed; no new ORM feature enters v1 without ADR.

---

## R-13 — Deployment guidance without a portability layer

**Recommendation:** Publish a Bun-first deployment guide (process management, proxy trust, env, build output, health/shutdown) and explicitly reject Nitro-style presets.

**Category:** Deployment / identity.

**Current implementation:** `kwiva build` produces client bundle; examples boot a Bun server; no deployment docs.

**Evidence:** `cli/commands/build.ts:16-54`; `examples/helpdesk-app/src/bootstrap/server.ts:84-120`; no deployment doc in `docs/framework/`.

**Problem:** "Ready for production" cannot be claimed without deployment guidance.

**Impact on developers:** Unknown how to run built apps behind a proxy, set secrets, or drain shutdown.

**Architectural implications:** Docs only; no runtime abstraction.

**Reference framework inspiration:** Nitro's presets are the thing to _not_ copy; adopt its explicit runtime-config discipline only.

**Proposed Kwiva approach:** `docs/framework/deployment.md` with one recommended topology: Bun server + built client + reverse proxy; documented env vars, trusted-proxy setting, graceful shutdown, health endpoint pattern.

**Performance implications:** None.

**Type-safety implications:** None.

**Developer experience benefits:** Deployable apps.

**Breaking changes:** None.

**Implementation complexity:** Low.

**Priority:** P2.

**v1.0 requirement:** Important for "production-ready" claim; not a code blocker.

**Acceptance criteria:** Guide exists; example app demonstrates health endpoint and shutdown.

---

## R-14 — Institutionalize benchmarking

**Recommendation:** Keep the Kwiva-only harness in the repo, add perf budget checks, and re-measure on Linux CI hardware before making any public performance claim.

**Category:** Performance engineering.

**Current implementation:** No benchmark existed; this assessment added `bench/`.

**Evidence:** repository inventory (no bench/perf scripts); `bench/results.json` from 2026-12-03.

**Problem:** Performance work cannot be verified or guarded without a reproducible harness.

**Impact on developers:** Regressions go unnoticed; claims are unverifiable.

**Architectural implications:** Harness is a development artifact, not a package; no engine leak.

**Reference framework inspiration:** SaltyAom's bun-http-framework-benchmark route set and metrics.

**Proposed Kwiva approach:** Promote harness to `bench/` at repo root or under `scripts/bench`; add npm script; document exact machine requirements; compare only with identical tooling/hardware; add an allocation profile case.

**Performance implications:** Enables measurement, not optimization by itself.

**Type-safety implications:** None.

**Developer experience benefits:** Trustworthy perf story.

**Breaking changes:** None.

**Implementation complexity:** Low.

**Priority:** P2.

**v1.0 requirement:** No, but strongly recommended.

**Acceptance criteria:** `bun run bench` documented; results include versions/hardware; no unsupported claim in README.

---

## R-15 — Defer M12, studio/ui-kit and adapter maturation decisions

**Recommendation:** Do not add M12 Studio/panel/ui-kit packages, cloud/AI feature specs, or promote 0.0.1 adapters before v1 ships.

**Category:** Scope control.

**Current implementation:** Large feature specs exist (`docs/features/`, `docs/integrations/`); ADR registry reserves blocks through 0131; five adapters at 0.0.1.

**Evidence:** `docs/framework/README.md:27-37`; `docs/phases/00-master-plan.md:112-129` (M12 deferred); package versions from manifests.

**Problem:** Feature catalogue inflation delays a credible stable release.

**Impact on developers:** A focused framework is easier to adopt and maintain.

**Architectural implications:** Keeps package graph small; avoids new engines and ADRs.

**Reference framework inspiration:** AdonisJS's "practical, not overengineered" stance.

**Proposed Kwiva approach:** Publish an explicit deferred-features list ([21](21-deferred-features.md)); promote adapters only when a v1-critical path requires them and after maturity review.

**Performance implications:** None.

**Type-safety implications:** None.

**Developer experience benefits:** Clear roadmap; no half-built surface.

**Breaking changes:** None.

**Implementation complexity:** None (decision).

**Priority:** P3 (deliberate rejection/deferral).

**v1.0 requirement:** No.

**Acceptance criteria:** v1 release notes state deferred scope; no new package in v1 other than promoted existing ones.

---

## Priority summary

| P0                                                                          | P1                                                                                                  | P2                                                                          | P3                  |
| --------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- | ------------------- |
| R-01 engine pin, R-02 CLI binary, R-03 DB ownership, R-04 shutdown, R-05 CI | R-06 precompute, R-07 allocations, R-08 DI contract, R-09 API standard, R-10 scaffold, R-11 testing | R-12 ORM freeze, R-13 deployment guide, R-14 benchmark institutionalization | R-15 deferred scope |

Cross-references: [16-prioritization via scorecard](22-v1-readiness-scorecard.md),
[24-implementation-roadmap.md](24-implementation-roadmap.md).
