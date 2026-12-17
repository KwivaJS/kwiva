# 10 — Performance analysis (measured and hypothetical)

**Spec baseline:** [`docs/framework/bun-native-runtime.md`](../../docs/framework/bun-native-runtime.md),
[`ADR-0001`](../../docs/framework/adr/ADR-0001-bunserve-http-runtime.md),
`bench/results.json` from this assessment.

## Rules observed

1. No parity claims. SaltyAom's published numbers were measured on different
   hardware and are context only.
2. Kwiva-only measurement; harness in [`bench/`](bench/), methodology in
   [23-performance-benchmark-plan.md](23-performance-benchmark-plan.md).
3. Everything not measured is labelled **hypothesis**.

## Measurement setup

Bun 1.4.0, win32/x64 (MINGW64_NT-10.0-22000), Go 1.25.2 with bombardier
(`bombardier version unspecified windows/amd64`). **3 s per case, 64
connections** (video: 8 connections, 2 s, 10 s timeout), a fresh Kwiva server
process per scenario, and 20 unrequested background routes registered to make
route lookup realistic. This mirrors the reference benchmark's route set and
tooling. `results.json` records exact versions, platform and per-case status
counts.

Run-to-run variance is significant (e.g. ping ranged ~19k–27k req/s across
bombardier runs on this Windows host, and bombardier's own `rps.stddev` is
reported in the JSON). **Use these as relative indicators within a run, not
absolute capabilities.**

## Final measured run (2026-12-03T11:57:35Z)

| Case                       |      RPS |   Mean ms |     P50 |     P95 |     P99 |    2xx |    4xx | 5xx |
| -------------------------- | -------: | --------: | ------: | ------: | ------: | -----: | -----: | --: |
| ping (`GET /`)             | 27,107.0 |   2,358.8 |   2,001 |   4,318 |   6,004 | 81,282 |      0 |   0 |
| query (`/id/1?name=bun`)   | 23,113.6 |   2,764.6 |   2,194 |   5,571 |   7,592 | 69,371 |      0 |   0 |
| body (`POST /json`)        | 22,653.5 |   2,820.3 |   2,203 |   5,002 |  14,366 | 68,049 |      0 |   0 |
| video (14 MB stream)       |     21.7 | 332,660.6 | 341,045 | 482,231 | 486,603 |     49 |      0 |   0 |
| middleware ×1              | 22,620.2 |   2,826.6 |   2,300 |   5,251 |   8,451 | 67,831 |      0 |   0 |
| middleware ×3              | 24,428.4 |   2,616.7 |   2,283 |   4,273 |   6,003 | 73,298 |      0 |   0 |
| validation                 | 26,417.7 |   2,419.9 |   2,203 |   3,966 |   6,133 | 79,252 |      0 |   0 |
| error (expected 404 → 4xx) | 22,804.1 |   2,803.1 |   2,554 |   4,500 |   6,069 |      0 | 68,422 |   0 |
| service (`loadService`)    | 27,584.7 |   2,316.5 |   2,017 |   4,046 |   6,164 | 82,832 |      0 |   0 |

Startup to first successful response: **296.4 ms** (cold, fresh process);
earlier warm runs measured 3.2–19.2 ms with a Bun/fetch driver — different
client and conditions, so treat the range as indicative only. Bundle:
561.6 KB for the minified entry with `@kwivajs/*` external — **not comparable** to
SaltyAom's single-bundle figures.

## What the measurements do and do not show

**Shown:**

- Zero unexpected statuses in every case; the error case produced only the
  expected 4xx responses, and the service case resolved `loadService` correctly
  under load.
- Streaming a 14 MB file without application-level buffering works; the video
  case is transfer/connection-bound, not framework-bound.
- One vs. three no-op middleware steps and a Standard Schema validation step
  fall within the noise band of this host. This is an honest null result, **not**
  proof of zero overhead.

**Not shown:**

- Absolute req/s comparable to Elysia/Hono/H3 — different client, OS and
  machine. No claim is made.
- Per-request allocation counts, CPU utilization, GC pauses, or sustained-load
  memory growth. No profiler was run.

## Code-level hypotheses (to verify before optimizing)

| ID  | Hypothesis                                                           | Evidence                                                         | Verification                                |
| --- | -------------------------------------------------------------------- | ---------------------------------------------------------------- | ------------------------------------------- |
| H-1 | Unused `new Response()` and `crypto.randomUUID()` per request        | `core/src/context/context.ts:99-108`                             | Allocation sampling; remove and re-measure  |
| H-2 | Headers and cookies parsed 2–3× per request                          | `http/pipeline/context.ts:268-334`, `:223-236`, `input.ts:56-67` | Instrument counters; memoize per request    |
| H-3 | `splitInput` introspects schema shape on every request               | `input.ts:33`, `context.ts:191-220`                              | Precompute at boot; benchmark               |
| H-4 | `applyHeaders` clones Response when staged                           | `context.ts:77-87`                                               | Compare CORS-enabled route before/after     |
| H-5 | Middleware awaits serially per request                               | `before-handle.ts:39-59`                                         | Precompute chain; preserve ordering         |
| H-6 | Elysia compiled validation path is bypassed                          | `server/mount.ts:93-95`                                          | Separate ADR-gated experiment               |
| H-7 | `Object.assign(ctx, app.decorate)` + resolver awaits per request     | `before-handle.ts:107-115,153-154`                               | Precompute resolver list                    |
| H-8 | Route id derivation by verb+counter requires explicit names at scale | `define-controller.ts:318-326`                                   | DX measurement (hit while building harness) |

## Optimization guardrails

- **Correctness before speed.** Preserve ordering: middleware → bindings →
  authorization → hooks → resolvers → handler.
- **Measure before and after with the same harness**, five repetitions, report
  ranges; do not commit a single-run number.
- **Separate lightweight and application-level results**; comparing a bare Hono
  handler to a validating Kwiva endpoint is invalid.
- **No unsupported claims.** Do not say "as fast as Elysia" without identical
  hardware and tooling.

## Priority mapping

R-06 (P1) for H-3/H-5/H-7; R-07 (P1) for H-1/H-2/H-4; R-14 (P2) to
institutionalize; R-01 (P0) precedes any runtime optimization.

Cross-references: [09-runtime-architecture.md](09-runtime-architecture.md),
[13-routing-and-middleware.md](13-routing-and-middleware.md),
[23-performance-benchmark-plan.md](23-performance-benchmark-plan.md).
