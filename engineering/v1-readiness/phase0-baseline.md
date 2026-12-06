# Phase 0 baseline — evidence freeze (2026-12-04)

## Repository state (recorded before the Phase 0/1/2 commits)

- `HEAD = 7b5ea8b33b7ba9bee855c0f87f7aad1dea62f9f2`
- `git status --porcelain | wc -l = 196` (pre-existing R4 working tree plus
  Phase 0/1 edits below). **No reset, stash, or bulk commit was performed** —
  the uncommitted work is preserved exactly as found.
- CI before Phase 1: `bun run ci` green (typecheck/lint/unit/build/
  functionality) with the new lint stage and example-verification stage
  described below; after all Phase 1 edits it is re-verified green.

**Follow-up (2026-12-06):** the Phase 0/1/2 work was committed in
`778ded6..db3c281`; the pre-existing R4 tree (190 paths) remains uncommitted as
found. `bun.lock` was reconciled with the already-modified package manifests
when root `oxlint` and the PGLite runtime dependency were added; its diff
matches those manifest edits.

## ADR numbers allocated

- `ADR-0136-elysia-beta-risk-acceptance.md` — R-01: no stable Elysia 2 exists;
  RC upgrade broke 3 WebSocket tests; pin `2.0.0-beta.30` with named upgrade
  trigger.
- `ADR-0137-app-owned-database-and-shutdown.md` — R-03/R-04:
  `AppContext.database` seam, deprecated `configureDatabase` shim,
  `AppServer.shutdown()` and `BootedRoot.shutdown()` ordering.

## Benchmark baseline — Kwiva-only, bombardier `-c64 -d3s`, fresh server/case

Five consecutive runs of `bun engineering/v1-readiness/bench/run.ts`
(2026-12-04T08:52Z–08:54Z). Bun 1.4.0, win32/x64, startup 259.4–450.5 ms,
bundle 562.0 KB, zero unexpected statuses in every run.

| Case  |    Run 1 |    Run 2 |    Run 3 |    Run 4 |    Run 5 | Range (req/s) |
| ----- | -------: | -------: | -------: | -------: | -------: | ------------: |
| ping  | 33,472.8 | 25,799.9 | 27,396.7 | 30,054.5 | 27,046.8 | 25,800–33,473 |
| query | 27,783.9 | 23,693.2 | 25,018.8 | 28,413.6 | 14,544.0 | 14,544–28,414 |
| body  | 26,338.9 | 25,960.4 | 21,292.2 | 28,393.0 | 13,658.3 | 13,658–28,393 |

**Host noise is large** (≈2× swing on query/body in run 5). These numbers are a
baseline for _this Windows host only_; they are not framework comparisons and
not parity claims. See `23-performance-benchmark-plan.md`.

## Phase 0 exit status

All Phase 0 checks complete: tree state recorded, CI run, five benchmark
repetitions recorded, ADR numbers assigned. No production source was changed
by Phase 0 itself; the baseline is the input to Phase 1.
