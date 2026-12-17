# 23 — Reproducible benchmark plan and results

**Reference methodology:** [`SaltyAom/bun-http-framework-benchmark`](https://github.com/SaltyAom/bun-http-framework-benchmark)
(README consulted 2026-12-03). **Scope:** Kwiva-only, per user decision.

## Harness location

```
bench/
├── app.ts          Kwiva server: four reference routes + app-level cases + 20 background routes
├── run.ts          spawn server per case → bombardier → parse JSON → results.md/json
├── results.json    machine-readable latest run
├── results.md      human-readable latest run
└── public/benchmark.bin   14 MB synthetic stream source (generated on first run)
```

No file under `packages/` was changed. `app.ts` imports package sources by
relative path because the root workspace does not link `@kwivajs/*` packages to
itself.

## Aligned with the reference

| Reference element                                   | Kwiva implementation                                                              |
| --------------------------------------------------- | --------------------------------------------------------------------------------- |
| `GET /` → `Hi`, `text/plain`                        | `ctx.text("Hi")`                                                                  |
| `GET /id/:id?name=bun` → `1 bun`, `x-powered-by`    | dynamic param + query, `ctx.header(...)`; no hardcoded index                      |
| `POST /json` → parse + re-serialize                 | `ctx.json(ctx.input.body)` after `resolveBody`                                    |
| `GET /video` stream 14 MB, no buffering, `no-store` | `Bun.file(...).stream()` in a native `Response`                                   |
| bombardier load generator                           | Go 1.25.2, `bombardier@latest` installed via `go install`, `-o json -l`           |
| Bundle size, startup, RSS                           | bundle & startup implemented; **RSS not captured** on win32 (no reliable `/proc`) |
| Background routes for realistic lookup              | 20 unrequested `/background/*` GET routes                                         |
| Separate fresh process per target                   | fresh Kwiva server per scenario                                                   |

## Deviations, stated honestly

1. **Kwiva-only.** No Elysia/Hono/H3 comparison was run, per user instruction.
2. **Connections/duration:** 64 connections / 3 s (video 8 / 2 s / 10 s timeout)
   on this Windows host, versus the reference's higher settings on Linux.
3. **RSS not measured**; `results.json` records platform and bundle/startup only.
4. **Synthetic video file** (14 × 1 MB buffer) instead of the reference MP4;
   size and streaming semantics match, content does not.
5. **Bombardier version string is "unspecified"** upstream; Go version and
   platform are recorded instead.

## Metric definitions

- **RPS** — bombardier `result.rps.mean`; `stddev` and percentiles are retained
  in `results.json`.
- **Latency** — bombardier `result.latency.mean` and `percentiles.{50,95,99}`
  in milliseconds; includes client-side queueing at 64 connections.
- **Status counts** — `req2xx/req4xx/req5xx`; the error case's 4xx is expected.
- **Startup** — spawn → first successful `GET /`, includes Bun process and
  module graph load; cold/warm variance is high.
- **Bundle** — `Bun.build({ minify: true, target: "bun", external: ["@kwivajs/*"] })`
  entry size; not a whole-app single bundle.

## Latest measured run

`Generated: 2026-12-03T11:57:35Z` · Bun 1.4.0 · bombardier (Go 1.25.2) ·
win32/x64 · 3 s · 64 connections · startup 296.4 ms · bundle 561.6 KB.

| Case         |      RPS |   Mean ms |     P50 |     P95 |     P99 | Expected status |
| ------------ | -------: | --------: | ------: | ------: | ------: | --------------- |
| ping         | 27,107.0 |   2,358.8 |   2,001 |   4,318 |   6,004 | 2xx             |
| query        | 23,113.6 |   2,764.6 |   2,194 |   5,571 |   7,592 | 2xx             |
| body         | 22,653.5 |   2,820.3 |   2,203 |   5,002 |  14,366 | 2xx             |
| video        |     21.7 | 332,660.6 | 341,045 | 482,231 | 486,603 | 2xx             |
| middleware-1 | 22,620.2 |   2,826.6 |   2,300 |   5,251 |   8,451 | 2xx             |
| middleware-3 | 24,428.4 |   2,616.7 |   2,283 |   4,273 |   6,003 | 2xx             |
| validation   | 26,417.7 |   2,419.9 |   2,203 |   3,966 |   6,133 | 2xx             |
| error        | 22,804.1 |   2,803.1 |   2,554 |   4,500 |   6,069 | 4xx             |
| service      | 27,584.7 |   2,316.5 |   2,017 |   4,046 |   6,164 | 2xx             |

Full per-run status counts and bombardier's own RPS distribution are in
[`results.json`](../../bench/results.json).

## Same-machine controlled contrast (measured, no repo changes)

To answer "why is Kwiva lower than the published SaltyAom table", raw `bun`,
raw `elysia@2.0.0-beta.30`, `hono@4.13.23`, `h3@2.0.8`, and Kwiva were measured
on **this same Windows host**, **same bombardier `-c64 -d3s`**, fresh process
per case, **same 20 background routes**, 2 repetitions averaged. Isolated temp
project; no repository files changed. `ping`/`query`/`body`, RPS:

| Target            |       ping |      query |       body |
| ----------------- | ---------: | ---------: | ---------: |
| bun (`Bun.serve`) |     ~55.9k |     ~51.5k |     ~52.1k |
| elysia (raw)      |     ~54.5k |     ~50.4k |     ~43.4k |
| hono (raw)        |     ~52.6k |     ~31.3k |     ~41.9k |
| h3 (raw)          |     ~38.1k |     ~49.0k |     ~38.5k |
| **kwiva**         | **~29.5k** | **~24.6k** | **~25.1k** |

Reading:

1. **Machine/OS gap, not a Kwiva regression.** Raw frameworks cap at
   **~38–56k req/s on this Windows host**, far below SaltyAom's **Linux** raw
   numbers (~174k raw `bun`, ~407k raw `elysia`, ~168k `hono`, ~173k `h3`).
   Absolute req/s are hardware/OS-bound; SaltyAom pins a different machine.
2. **Kwiva layering on the same engine.** Kwiva runs its own pipeline on top of
   raw `elysia`, so Kwiva is consistently below raw `elysia`/`hono`/`h3` on
   identical conditions (~1.8–2.9× depending on case). The overhead maps to
   R-06/R-07 hypotheses; it is measured as a gap, not yet attributed to one
   cause, and not called a regression.
3. **Run-to-run variance.** On this shared, noisy host ordering shifted slightly
   between repetitions and req/s varied ~±25%. A single 3 s run is not a
   ranking; five+ repetitions on a quiet host are required.
4. **Fairness controls applied.** Same connections/duration, fresh server,
   identical background-route count, identical route semantics. Kwiva
   additionally mounts OpenAPI and extra app-level routes in its `app.ts`, a
   residual confound in its favour being fairer (higher) Kwiva numbers needed.

   **Update 2026-12-03:** Kwiva can now disable OpenAPI. `mountOpenAPI` honors
   `OpenAPIOptions.enabled`, `bootApp({ openAPI: false | { enabled:false } })`,
   `bootAppFromRoot` accepts `openAPI: boolean | OpenAPIOptions`, and a
   `src/config/openapi.ts` section is read when no explicit arg is given
   (precedence: explicit arg > `src/config/openapi.ts` > default `enabled:true`;
   `applyConfigSections` validates it). With OpenAPI off, no `/docs`, no
   `/openapi.json`, no `@elysia/openapi` mount, no `manifestReferences`/
   `modelSchemas`, and no extra routes. The bench app now disables OpenAPI by
   default (`openAPI: { enabled: false }`; `BENCH_OPENAPI=1` re-enables) and
   registers app-level cases conditionally (`BENCH_APP_LEVEL=0`) so the Kwiva
   route table can match raw `bun`/`elysia`/`hono`/`h3` + 20 background.
   Verified: `/docs`,`/openapi.json` 404 when disabled, 200 when enabled.

5. **Still not identical to SaltyAom.** Windows vs Linux, different hardware,
   and Kwiva-not-raw layering remain. The clean test recommended — re-running
   this harness on **Linux CI hardware** — **cannot be done from this Windows
   host** and was not faked.

## Application-level cases (not part of the reference comparison)

`middleware-1`, `middleware-3`, `validation`, `error`, `service` exist to detect
regressions in Kwiva's own pipeline. They must always be reported separately
from the three core HTTP cases. In this run they are within the host's noise
band; that is a baseline, not a performance guarantee.

## Reproduce

```bash
bun run bench
# five repetitions, named artifact, 5 s per case:
BENCH_RUNS=5 BENCH_DURATION=5s BENCH_OUT=phase2-before.json \
  bun run bench
# optional: BENCH_CONNECTIONS=500 BENCH_PORT=34123 BENCH_MD_OUT=name.md
```

`BENCH_RUNS` repeats the whole suite and adds `summary.medianRps/minRps/maxRps`
per case plus all per-run data to the JSON; `BENCH_OUT` avoids overwriting the
latest `results.json`. The `headers` application-level case stages a response
header and reads a cookie.

Requirements: Bun ≥1.4, Go-installed bombardier on `PATH` or `BOMBARDIER`
pointing at the binary. The runner kills every server it spawns. Machine
requirements for comparable numbers: same OS/architecture, same Bun and
bombardier (Go) versions, same connection count and duration, and a quiet host.
This host is win32/x64; CPU model is not captured, so absolute req/s here must
never be compared with numbers from another machine. Every artifact records
`generatedAt`, `bun`, `platform`, `arch`, `duration`, `connections`, `bundle`
and per-run data; the empty bombardier version string means "unspecified"
upstream (Go version recorded separately in the baseline doc).

## Phase 2 controlled runs (five repetitions each)

R-06 and R-07 were measured against the five-run Phase 2 baseline on this host
with `BENCH_RUNS=5 BENCH_DURATION=5s`: ping 32,924 median req/s, query 27,612,
body 33,326, headers 29,647, validation 31,595, service 33,541. The confirming
sets stayed inside each case's baseline min/max band; no case median regressed.
The structural wins are a boot-time route pre-pass and fewer per-request
allocations, not a req/s gain above this host's noise floor. Artifacts:
`bench/phase2-before.json`, `bench/phase2-r06-after*.json`,
`bench/phase2-r07-after*.json`, `bench/phase2-r07-reverted.json`.
Full tables and the A/B/A revert that separated host drift from regression are
in [phase2-results.md](phase2-results.md).

## Acceptance for performance claims

1. Same machine, OS, Bun version, bombardier version, connection count and
   duration for compared runs.
2. At least five repetitions; report ranges, not a single peak.
3. Zero unexpected statuses in every compared case.
4. Application-level and lightweight HTTP cases reported separately.
5. No public claim of parity with another framework unless that framework was
   measured under the identical conditions above.

Cross-references: [10-performance-analysis.md](10-performance-analysis.md),
[19 R-14](19-v1-feature-recommendations.md).
