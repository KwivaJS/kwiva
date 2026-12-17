# Bottleneck analysis

> Ranked suspects with evidence and a verification plan. Contributions marked
> (hypothesis) must be measured before being quoted as fact.

## B1. Dual dispatch pipeline (structural, largest)

**Evidence.** Kwiva routes are mounted on Elysia and the entire Kwiva pipeline runs
inside `beforeHandle` (`http/src/server/mount.ts:81-105`). Elysia also parses the
body, routes and serializes. Measured 2.63×/2.80×/2.69× slower than bare Bun on
ping/param/json.
**Hypothesis.** The second pipeline (and its context machinery) dominates.
**Verify.** Implement a single-pipeline prototype and compare ping RPS.
**Fix.** Own the request handler; one dispatch.

## B2. Per-request context construction (local, large)

**Evidence.** ~17 closures, a `Set`, params copy, unused `Response`
(`http/src/pipeline/context.ts:287-355`; `core/src/context/context.ts:127-129`).
**Hypothesis.** Context is a significant share of ping cost.
**Verify.** Allocation counters and a context-only micro-benchmark.
**Fix.** Prototype methods, lazy getters, no `Response`.

## B3. Middleware runner closures (local, medium)

**Evidence.** A fresh `next` closure per middleware per request
(`before-handle.ts:80-88`).
**Verify.** mw3 vs ping delta with and without the fix.
**Fix.** One `next` per request.

## B4. Async-context fan-out (local, medium)

**Evidence.** Seven ALS instances; `runWithContext`, `runWithRequest`,
`provideConfig` entered per request (`before-handle.ts:203-212`).
**Hypothesis.** Async-context entry is not free (must be measured on Bun 1.4).
**Verify.** Micro-benchmark: 1 vs 3 vs 7 ALS entries per request.
**Fix.** One composite scope.

## B5. Validation (local, small-medium)

**Evidence.** Per-section `~standard.validate` per request plus output validation
(`before-handle.ts:253-259`).
**Verify.** Validated vs unvalidated route.
**Fix.** Output validation off in prod; no clones; only declared sections.

## B6. Logger + request id (local, small)

**Evidence.** Child logger per request and `crypto.randomUUID()` when no header
(`core/src/context/context.ts:134-141`).
**Verify.** Ping with/without logger.
**Fix.** Level check, cheap id.

## B7. Startup discovery and imports (startup, large)

**Evidence.** 532–1,072 ms startup vs 40–50 ms bare Bun; sequential unit imports
(`core/src/app/discover.ts:146-196`); CLI client build assembles the app several
times (`cli/src/server/build.ts:265-272`).
**Verify.** Startup breakdown by phase.
**Fix.** Parallel imports, one discovery pass, optional generated manifest.

## B8. Data-layer hot spots (DB-backed, medium)

**Evidence.** OFFSET iteration, sequential federated search, unscoped second
count, transaction per save, relation instance copies
(`data/src/query/actions/iterate.ts`, `search/search-across.ts:93-139`,
`rest/routes.ts:215`, `model/instance/persist.ts:26-32`, `relations/planner.ts:37`).
**Verify.** PGlite benchmark per operation.
**Fix.** Keyset, parallel/union, scoped count, caller-driven transactions.

## B9. Cache serialization (cache-heavy, medium)

**Evidence.** JSON + Date tagging through Keyv for every access, even memory
(`core/src/store/encoding.ts:22-59`).
**Verify.** Cache get/set micro-benchmark.
**Fix.** Memory driver stores values; codec only at external drivers.

## B10. Unbounded structures (memory risk, not throughput)

**Evidence.** Process-global rate-limit map, unbounded WS inbox, presence rooms.
**Verify.** Soak test.
**Fix.** Bounded queues, eviction, per-instance state.

## Recoverability model

| Class      | Items     | Expected                            |
| ---------- | --------- | ----------------------------------- |
| Structural | B1        | Large; requires architecture change |
| Local      | B2–B6, B9 | Meaningful cumulative gain          |
| Startup    | B7        | Large for cold start                |
| Data       | B8        | Case-dependent                      |
| Memory     | B10       | Safety, not speed                   |

The budget (`performance-budgets.md`) cannot be reached by local fixes alone if
B1 is not addressed; conversely, B1 alone will not reach it without B2–B4.
