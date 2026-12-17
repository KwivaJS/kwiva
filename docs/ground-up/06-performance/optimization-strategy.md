# Optimization strategy

> Ordered by expected impact, each step with a verification method.
> Measured baseline: Kwiva 12,144 / 9,370 / 8,356 / 15,382 RPS vs bare Bun
> 31,989 / 26,217 / 22,471 / 29,535 (ping/param/json/mw3).

## Step 1 — Remove the second dispatch pipeline

**Problem.** Kwiva registers routes on Elysia and runs its whole pipeline inside
`beforeHandle` (`http/src/server/mount.ts:81-105`).
**Change.** Kwiva owns the request handler on `Bun.serve` (or uses Elysia's
lifecycle natively without a second pipeline).
**Verify.** ping/param/json RPS vs bare Bun.
**Expected.** The largest single gain; addresses the structural gap.

## Step 2 — One context allocation

**Problem.** ~17 closures, a `Set`, and an unused `Response` per request
(`http/src/pipeline/context.ts:287-355`).
**Change.** One object with shared prototype methods; lazy getters for
cookies/body/headers; no `Response` unless requested.
**Verify.** Allocation counters + ping RPS.

## Step 3 — Shared middleware runner

**Problem.** One `next` closure per middleware per request
(`before-handle.ts:80-88`).
**Change.** Index-based loop with a single `next` per request.
**Verify.** mw3 RPS; micro-benchmark of the runner.

## Step 4 — One runtime scope

**Problem.** Seven ALS instances; several entered per request.
**Change.** One `AsyncLocalStorage<RuntimeScope>` entered once.
**Verify.** Micro-benchmark of request scope entry; ping RPS.

## Step 5 — Precompiled validation

**Problem.** Sections split at mount (good), but each request calls
`~standard.validate` and allocates errors; output validation runs by default.
**Change.** Keep split-at-boot; output validation off in production; no
intermediate clones; declared sections only.
**Verify.** validation scenario RPS.

## Step 6 — Response shaping without extra Responses

**Problem.** Any staged header forces `Response.json`, changing content type
(`before-handle.ts:270-274`).
**Change.** Build the final Response once; merge headers into it.
**Verify.** headers scenario; content-type assertions.

## Step 7 — Cheap request metadata

**Problem.** Child logger + `crypto.randomUUID()` per request.
**Change.** Logger allocation only when a level is enabled; reuse a header id or
a cheap id generator.
**Verify.** ping RPS; logger micro-benchmark.

## Step 8 — Startup: discovery and assembly

**Problem.** Measured startup 532–1,072 ms vs 40–50 ms bare Bun; sequential
imports of every unit; repeated `assembleApp` in CLI builds.
**Change.** Parallel imports, single discovery pass, optional generated manifest,
no source-tree writes at boot.
**Verify.** Startup time on the reference app.

## Step 9 — Data-layer hot spots

Keyset pagination for `chunk`/`lazy`; parallel `searchAcross`; scoped metadata
count; transaction only when needed; relation loader without full-instance copies.
**Verify.** DB-backed benchmark with PGlite.

## Step 10 — Cache without needless encoding

Memory driver stores values directly; external drivers keep the codec; batch and
increment supported.
**Verify.** Cache micro-benchmark.

## What not to optimize

- `JSON.stringify` (platform).
- Elysia internals (owned by the engine).
- Bun's socket handling.
- Micro-benchmarks that do not appear in a full request.

## Regression control

Every step is benchmarked before/after with the same harness, recorded in
`06-performance/bottleneck-analysis.md`, and guarded by budgets where stable.
