# 22 — Implementation Roadmap

Phases are dependency-ordered. Every phase ends with `bun run ci` green and a
changeset if public surface changes. Estimates are relative (S/M/L), not days.

## Phase 1 — Correctness triage (foundation, no new abstractions)

Objectives: eliminate the P0 defects that make production claims false.

Tasks:

- P1.1 `Vary: Accept` on every page response; append (not set) for `vary` in
  `scoped-request.ts`; test in `route.test.ts`.
- P1.2 Catch control flow from page middleware and map it like loaders; add a
  `controlFlowOf(error)` helper in `render/route-envelope.ts` (keeps
  `route.ts` under the 400-line budget and `renderRoute` under 80 lines).
- P1.3 Parse search before `beforeLoad`; expose `search` on `PageLoadContext`.
- P1.4 Seed/envelope `url` includes the query string; seed carries `search`;
  browser initial state reads it; history snapshot keeps the URL intact.
- P1.5 Refresh session from the envelope on commit (and keep the current
  session when absent).
- P1.6 Entry guard: hydrate only when the URL matches or a `/404` page is
  bundled; make `hydrateApp` fail with a clear message otherwise.
- P1.7 `onRecoverableError` on both `hydrateRoot` sites.

Affected: `render/route.ts`, `route-envelope.ts`, `navigation/{visit,hydration,history}.ts`,
`cli/server/build.ts`. Dependencies: none. Tests: unit + functionality.
Acceptance: all new regression tests pass; existing 122 tests green.
Risks: entry-generation string tests; size budget on `route.ts`.

## Phase 2 — One route manifest

Objectives: one enumeration, one tree, no drift.

- P2.1 Single CLI collection pass emitting `routes.gen.ts` (descriptors, tree,
  module maps, `RegisteredPages`) and keeping RPC route types in
  `route-tree.gen.ts`.
- P2.2 Delete the entry page scan; the entry imports the manifest.
- P2.3 One layout scanner in the CLI, re-exported/shared with `discoverLayouts`
  semantics; validate layout modules as components at build time.
- P2.4 Add ambiguity detection to `buildTree` (compiled-shape comparison).
- P2.5 Define page-vs-RPC precedence explicitly and enforce it in the owned
  matcher; reduce the controller to one owned route entry.

Acceptance: generated artifacts are byte-deterministic; a duplicate-shape route
fails codegen with a clear error; server and client trees are the same object
shape from the same source.

## Phase 3 — One route executor

- P3.1 Extract `executor.ts` with the stage order
  `middleware → search → beforeLoad → layout loaders → page load`.
- P3.2 `RouteResult` union; one HTTP mapping in `route.ts`.
- P3.3 Structured error payloads in the envelope; fields for 400.
- P3.4 Thread `AbortSignal` into loaders and stream cancellation.
- P3.5 Replace `renderPageElement`'s masking with real error propagation.
- P3.6 Add an integration test asserting the exact stage order.

## Phase 4 — Layouts from the tree

- P4.1 Codegen associates layouts to nodes (`layoutIds`).
- P4.2 Resolve once per request; reuse for data/head/compose.
- P4.3 Sequential layout loaders (root→leaf) with `parallel` opt-in; layout data
  available to deeper layouts.
- P4.4 Layout `middleware` and optional `errorComponent` exports.
- P4.5 Head from layout data (`head(ctx)`).

## Phase 5 — SSR, document and head

- P5.1 Head collector: merge, dedupe by `name`/`property`, title template,
  layout-derived head.
- P5.2 Document contract (custom document component or config).
- P5.3 `lang`, body attributes, charset/viewport defaults, modulepreload and
  preconnect for the entry.
- P5.4 Reject protocol-relative URLs in the URL policy.
- P5.5 Client head applier removes stale tags.

## Phase 6 — Streaming correctness

- P6.1 Backpressure-aware pump (`pull` instead of unbounded `start`).
- P6.2 Abort propagation from the request.
- P6.3 Post-shell error contract: log via `onError`, keep the document
  closable, rely on React's client retry + ErrorBoundary; document the status
  rule (status decided before the shell).
- P6.4 Always wire `onError` from the controller to the app logger.

## Phase 7 — Hydration ownership

- P7.1 Decide: full-root canonical, islands exclusive. Enforce with a dev
  error when both are used on one document.
- P7.2 Islands: shared ownership registry, `onRecoverableError`, better
  deserialization errors.
- P7.3 Seed validation (version + shape) with a clear failure.
- P7.4 Session view (allowlist) instead of the raw session.

## Phase 8 — Router state machine

- P8.1 Explicit states/transitions; events derived.
- P8.2 Blockers on popstate (restore or cancel), async-aware.
- P8.3 History snapshots store `{url, cacheKey, scrollY}`.
- P8.4 Fix `useNavigation`.
- P8.5 Hash preservation; throw on missing required params at runtime in dev.
- P8.6 Client search validation: render the boundary instead of silently using
  raw values.

## Phase 9 — Cache, prefetch, tenant scope

- P9.1 Bounded LRU cache with scope (`identity + tenant + locale` via an app
  `cacheScope()` hook).
- P9.2 Prefetch policy (`prefetch` option, GET only, dedupe, cancel),
  wire `setLinkPrefetcher` or remove it.
- P9.3 Remove or implement `preload`.
- P9.4 Rename `prefetchRoute`/`invalidateRoute` to avoid cross-package
  collisions.
- P9.5 Manual invalidation helper for mutations.

## Phase 10 — Build and assets

- P10.1 Per-route CSS association in the manifest.
- P10.2 Modulepreload for the initial route; parallel data + module load.
- P10.3 SRI support (optional).
- P10.4 Source-map policy.
- P10.5 (Deferred) prerender mode.

## Phase 11 — Security and performance

- P11.1 Redirect origin policy.
- P11.2 Negotiation parsing (`Accept` with q-values and vendor `+json`).
- P11.3 Compiled matcher index; keep the linear matcher as oracle.
- P11.4 Single-pass query discovery or explicit prefetch.
- P11.5 Benchmark harness in `bench/` with regression ratios.

## Phase 12 — Validation and release

- P12.1 Browser E2E suite (Playwright): navigation, back/forward, blockers,
  pending, 404 load, hydration mismatch, prefetch.
- P12.2 Security regression tests (Vary, seed, tenant, redirect, URL policy).
- P12.3 Docs reconciliation; remove drifted claims.
- P12.4 Changesets and release notes.

## Dependency graph

```
P1 ─► P2 ─► P3 ─► P4
        │     └──► P5 ─► P6
        └──► P8 ─► P9
P7 (after P1/P3)      P10 (after P2)
P11 (after P3/P4)     P12 (last)
```

## Acceptance criteria across the roadmap

- `bun run ci` green after every phase.
- No public API break within the major (barrel snapshot only additive).
- Every P0/P1 finding has a regression test.
- Matcher scaling and layout resolution measured before/after.

## Execution status (first cycle)

| Phase                  | Status                                                                                                                        |
| ---------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| 1 Correctness triage   | Done except the session view (deferred).                                                                                      |
| 2 One route manifest   | Collection pass unified; ambiguity detection done; page-vs-RPC precedence deferred.                                           |
| 3 Route executor       | Control-flow/error contract centralized; file extraction deferred.                                                            |
| 4 Layouts from tree    | Done: tree association, dynamic mirrors, one resolution, layout chain on the wire. Layout middleware/head callbacks deferred. |
| 5 SSR/document/head    | `lang`/body attributes, meta dedupe, negotiation done. Document contract and client pruning deferred.                         |
| 6 Streaming            | Backpressure, abort, default `onError` done.                                                                                  |
| 7 Hydration ownership  | Ownership marker done. Session view deferred.                                                                                 |
| 8 Router state machine | Popstate blockers, history index, hash preservation done. Reducer extraction deferred.                                        |
| 9 Cache/prefetch       | LRU + identity re-scope done. Tenant scope and prefetch policy deferred.                                                      |
| 10 Build/assets        | Server pipeline stays in the root barrel (subpath split deferred); per-route CSS deferred.                                    |
| 11 Security/perf       | Vary, URL policy, negotiation, matcher index done. Redirect origin policy deferred.                                           |
| 12 Validation/release  | Unit/functionality green; browser E2E pending.                                                                                |
