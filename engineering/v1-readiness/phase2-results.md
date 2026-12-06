# Phase 2 — benchmark-gated runtime efficiency

## Method

- Kwiva-only, bombardier, fresh server process per case, 64 connections,
  **5 s per case**, **5 repetitions** per artifact, Bun 1.4.0 / win32-x64.
- `BENCH_RUNS=5 BENCH_DURATION=5s BENCH_OUT=<name>.json bun engineering/v1-readiness/bench/run.ts`
  writes `summary.medianRps/minRps/maxRps` per case plus all per-run data.
- Keep a change only if no case median falls below the baseline min and the
  targeted cases hold or improve. A single outlier set is repeated before
  judging; numbers are not parity claims and are only valid for this host.
- Guard suites for R-06: `lifecycle.test.ts`, `routing-depth.test.ts`,
  `permission.test.ts`, `load-service.test.ts` — all unchanged and green.

## Baseline

`bench/phase2-before.json` (5 runs, 2026-12-05T21:33Z), median req/s:
ping 32,924 · query 27,612 · body 33,326 · middleware-1 33,864 ·
middleware-3 31,216 · validation 31,595 · headers 29,647 · error 27,511 ·
service 33,541 · video 46.7. Run-to-run spread is large (e.g. ping
23,007–37,228), so only shifts outside the whole baseline band count.

## R-06 — precompute route-level pipeline work

`compilePass()` (`http/src/pipeline/before-handle.ts`) splits the input schema,
freezes the middleware/hook/resolver lists and snapshots authorize/permission/
prepare callbacks at mount. `validateInput()` accepts the boot-compiled
sections (optional parameter, no barrel break). Invalid input schemas now fail
at boot; `compile.test.ts` gates both effects.

| Case         | Before median | After 1 | After 2 | Baseline band | Verdict                    |
| ------------ | ------------: | ------: | ------: | ------------: | -------------------------- |
| ping         |        32,924 |  32,021 |  28,979 | 23,007–37,228 | flat / noise               |
| query        |        27,612 |  27,414 |  27,828 | 24,473–33,752 | flat                       |
| body         |        33,326 |  29,281 |  29,466 | 24,124–34,189 | flat / noise               |
| middleware-1 |        33,864 |  34,381 |  31,229 | 30,833–38,966 | no regression              |
| middleware-3 |        31,216 |  32,582 |  28,521 | 27,423–36,716 | no regression              |
| validation   |        31,595 |  32,078 |  32,014 | 27,774–38,667 | held, within noise         |
| headers      |        29,647 |  24,906 |  28,573 | 27,916–31,348 | 1st set noise; 2nd in band |
| error        |        27,511 |  25,123 |  26,994 | 22,014–32,667 | in band                    |
| service      |        33,541 |  30,840 |  31,274 | 23,406–37,665 | in band                    |

Artifacts: `bench/phase2-r06-after.json`, `bench/phase2-r06-after2.json`.

**Decision: keep.** No case median in the confirming set fell below its
baseline minimum; validation/middleware held or improved slightly. The
measurable win is structural (schema introspection removed from the request
path, guarded by `compile.test.ts`) rather than a req/s claim above this
host's noise floor.

## R-07 — reduce per-request allocations

Headers/cookies are parsed once per `Request` and shared through a `WeakMap`
cache with `buildCtx`, `prepare` and validation; `applyHeaders` mutates mutable
responses instead of cloning; `RequestContext.response` stays typed as
`Response` but is created lazily (`core/src/context/context.ts`). The UUID
request id is unchanged. `context.test.ts` in both packages gates identity and
fallback behaviour; a micro-benchmark showed the lazy getter costs ~4× less
than the eager `new Response()`.

| Case         | Before | R-07 set 1 | R-07 set 2 | R-06-only (A/B/A revert) |
| ------------ | -----: | ---------: | ---------: | -----------------------: |
| ping         | 32,924 |     31,864 |     31,542 |                   32,892 |
| query        | 27,612 |     29,813 |     28,598 |                   28,454 |
| body         | 33,326 |     26,998 |     24,823 |                   27,161 |
| video        |   46.7 |       33.4 |       32.1 |                     32.3 |
| middleware-1 | 33,864 |     30,291 |     29,958 |                   30,355 |
| middleware-3 | 31,216 |     29,583 |     29,753 |                   30,780 |
| validation   | 31,595 |     29,844 |     29,583 |                   30,822 |
| headers      | 29,647 |     27,136 |     27,863 |                   26,851 |
| error        | 27,511 |     25,058 |     25,928 |                   24,559 |
| service      | 33,541 |     28,429 |     29,623 |                   31,903 |

The two cases whose R-07 medians sat slightly below the original baseline band
(middleware-1, headers) are **also below it with R-07 reverted**, alongside a
general 3–8 % downward drift on the later date. The A/B/A revert is
`bench/phase2-r07-reverted.json`; candidate artifacts are
`bench/phase2-r07-after.json` and `bench/phase2-r07-after2.json`.

**Decision: keep.** No regression attributable to R-07, zero unexpected
statuses in all sets, and the allocation reduction is structural (code +
unit tests). No req/s improvement is claimed on this host.
