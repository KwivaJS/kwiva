# Implementation roadmap

> Milestones after the current architecture decision. Effort is relative (S/M/L/XL),
> not a date estimate. Each milestone ends with a green gate and a review.

## M0 — Baseline (S)

- Snapshot the working tree; run `bun run ci`; record results.
- Move the cross-framework benchmark into `bench/compare`.
- Freeze the public API snapshot and technical-debt register.
- Exit: baseline documented; no source change.

## M1 — HTTP engine (XL)

- P0-01..06, P1-01..04.
- New dispatch on Bun, router, context, middleware, validation phases, error boundary,
  controllers/contracts/manifest/OpenAPI, WS parity, streaming.
- Exit: functional suite green; ping ≤1.3× bare Bun (stretch 1.15×); WS auth parity test.

## M2 — Runtime and kernel (L)

- P0-07..11.
- Runtime scope, resource stack, provider registry, lifecycle state machine,
  module visibility, `createApp`.
- Exit: two isolated apps; overrides; cycle errors; shutdown aggregation.

## M3 — Background runtime and infra (L)

- P1-11..16.
- Events via jobs, async queue contract, worker leases, scheduler, mail via jobs,
  storage guards, cache/KV instance scoping.
- Exit: durable integration; afterCommit; driver contract suites.

## M4 — Data completion (XL)

- P1-05..08 plus P0-12..15 hardening.
- Relations complete, pivot API, migration diff, search, hot spots, REST fixed or removed.
- Exit: PGlite integration; zero N+1; migration applied twice safely.

## M5 — Auth and authorization (L)

- P1-09..10.
- Cookie policy, session middleware, policies/gates, one precedence.
- Exit: HTTP/MCP/panel parity; cookie flags test.

## M6 — Client, codegen, testing (L)

- P1-17..18.
- Typed client, route-tree generation, WS hooks, test harness and fakes.
- Exit: type tests; no-port integration tests.

## M7 — CLI and products (XL)

- P1-19..20, P2 items chosen.
- CLI commands, generators, dev/build/serve, OpenAPI reference; UI/panel as scoped.
- Exit: scaffold installs and serves; no stubs in shipped commands.

## M8 — v1 release (M)

- P1-21..22.
- Examples, migration guide, API reference, changesets, pack/scaffold verification.
- Exit: release criteria (`release-criteria.md`) all satisfied.

## Parallelization

```
M1 ─────────────┐
M4 ─────────────┼──► M6 ──► M7 ──► M8
M2 ──► M3 ──────┤
M5 (after M1/M4)┘
```

M1 and M4 can proceed in parallel after M0; M2/M3 in parallel with them; M5 needs
M1 and M4; M6 needs M1 (manifest) and M4 (types); M7/M8 last.

## Review gates

Each milestone review checks:

1. `bun run ci` green.
2. Budgets or explicitly recorded regressions.
3. No new public engine types.
4. Docs updated with the change.
5. Technical-debt register updated (items closed or added).
6. Demo: the example app exercising the milestone runs.
