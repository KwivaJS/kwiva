# 18 — Production Readiness

Scoring: 0 missing, 1 inadequate, 2 partial with significant gaps, 3 functional
with important production limitations, 4 production-ready with manageable
limitations, 5 mature and comprehensively validated.

| Category                  | Score | Evidence                                                              |
| ------------------------- | ----- | --------------------------------------------------------------------- |
| Routing correctness       | 4     | One tested matcher; silent ambiguity and minimal normalization        |
| Route generation          | 3     | Deterministic but three independent producers                         |
| Type safety               | 3     | Typed Link params; search/load types do not flow                      |
| Page execution            | 4     | Clear stages; order bugs (beforeLoad/search, middleware control flow) |
| Middleware                | 3     | Server-only, no inheritance, control flow → 500                       |
| Layout composition        | 3     | Composes correctly; URL-prefix association, 3× resolution             |
| SSR correctness           | 4     | Fizz Bun renderer, correct document composition                       |
| Streaming                 | 3     | Genuine streaming; no backpressure/abort/post-shell error contract    |
| Document rendering        | 3     | Works; hard-coded shell, no custom document                           |
| Metadata management       | 3     | Shared normalization; no dedupe/templates, stale client tags          |
| Islands                   | 2     | Parallel model, not integrated, double-hydration hazard               |
| Serialization             | 3     | devalue + escaping; session exposure, no size/version validation      |
| Hydration                 | 3     | Standard root; no diagnostics, 404 crash, islands conflict            |
| Client navigation         | 3     | Abort/dedupe/redirect good; blockers bypassed on popstate             |
| Route caching             | 3     | Scoped by user, unbounded, tenant-blind                               |
| Prefetching               | 2     | Unwired by default, executes loaders, `preload` dead                  |
| Asset pipeline            | 3     | Splitting + hashing + manifest; no per-route CSS/preload/SRI          |
| Build integration         | 3     | Bun.build works; triple codegen, no prerender                         |
| Server/client isolation   | 4     | Subpath exports + gates; server pipeline in root barrel               |
| Security                  | 3     | Escaping solid; session exposure, no Vary, tenant cache               |
| Performance               | 3     | Measured linear matcher, 3× layouts, 4× query renders                 |
| Reliability               | 3     | Good unit coverage; stream/error edge cases weak                      |
| Browser compatibility     | 3     | Modern-browser APIs guarded; history quota behavior                   |
| Testing                   | 3     | 122 green unit tests; no browser/integration navigation tests         |
| Documentation             | 3     | Detailed but drifted (back/forward re-fetch claim)                    |
| Developer experience      | 3     | Coherent API; dead APIs, opaque errors                                |
| Cross-package integration | 3     | Controller adapter works; double matching, duplicate header staging   |

## Blockers (must fix before production claims)

1. 404 document ships a crashing client entry (C1).
2. Dual hydration ownership root vs islands (C2).
3. Missing `Vary: Accept` on negotiated responses (C3).
4. Full session serialized to the browser and never refreshed (C4).

## High priority

5. Single route manifest (H1).
6. Search before `beforeLoad`; middleware control-flow mapping (H2).
7. Initial search/URL correctness on hydration (H3).
8. Page-vs-RPC precedence owned by the matcher (H4).
9. Matcher/layout performance (H5).
10. Query discovery multi-render (H6).
11. Streaming error/backpressure/cancellation (H7).
12. Error identity transport (H8).
13. History snapshot payloads + blockers on popstate (H9).
14. Cache scope/bounds + prefetch policy (H10).
15. Layout association by route hierarchy (H11).

## Medium

Head dedupe/templates; Document contract; protocol-relative URL check; redirect
origin policy; router state machine; client search validation; Link hash/params;
island props; parseSearch error masking; server render masking; header staging
unification; negotiation parsing; 404 unification; layout data ordering;
asset per-route CSS; mutation integration; prerender; seed validation;
hydration diagnostics; naming collisions.

## Low

Remove `renderPage`; internalize `pageTree`/`pageDescriptors`; style nits.

## Features to remove

- `preload` option (dead).
- `renderPage` (deprecated duplicate).
- Legacy v1 envelope aliases (after one major).
- Islands unless made exclusive.

## Deferred capabilities

- Static generation/prerender.
- Server actions/forms.
- Interaction-triggered hydration.
- Per-route CSS splitting metadata.
- Cross-tab cache synchronization.

## Post-implementation delta

After the first implementation cycle (see report 19, "Implementation log"),
the following scores move:

| Category                                 | Was | Now | Why                                                    |
| ---------------------------------------- | --- | --- | ------------------------------------------------------ |
| Routing correctness                      | 4   | 4   | ambiguity rejected, index equivalence proven           |
| Routing performance (inside Performance) | 3   | 4   | 355 µs → 15 µs at 5,000 routes                         |
| Page execution                           | 4   | 4   | order fixed; page-as-component fixed                   |
| Middleware                               | 3   | 3   | control flow fixed; inheritance still missing          |
| Layout composition                       | 3   | 4   | tree association, dynamic mirrors, one resolution      |
| Streaming                                | 3   | 3   | backpressure/abort fixed; error contract still partial |
| Hydration                                | 3   | 4   | ownership guard, seed validation, diagnostics seam     |
| Client navigation                        | 3   | 4   | blockers on popstate, state machine still event-based  |
| Route caching                            | 3   | 3   | LRU added; tenant scope deferred                       |
| Security                                 | 3   | 3   | Vary and URL policy fixed; session view deferred       |
| Testing                                  | 3   | 4   | 144 tests incl. new regression coverage                |

The four P0 blockers: three fixed (404 entry, dual hydration guard, `Vary`);
the session view remains open.
