---
title: ADR-0136 — Elysia 2 beta pin: risk acceptance
status: Accepted
date: 2026-12-04
scope: @kwivajs/http
---

# ADR-0136 — Elysia 2 beta pin: risk acceptance

## Context

`@kwivajs/http` seals Elysia as its HTTP engine (ADR-0011) and pins
`elysia@2.0.0-beta.30` plus `@elysia/openapi@2.0.0-beta.4`
(`packages/http/package.json:31,37`). The v1.0 plan (R-01) required a stable
engine. On 2026-12-04 the npm registry shows **no stable 2.0.0**: `latest` is
`1.4.32` (the 1.x line Kwiva does not target), while the 2.x pre-release line is
at `2.0.0-rc.7` (Elysia) and `2.0.0-rc.1` (`@elysia/openapi`).

We tried upgrading to `2.0.0-rc.6`/`rc.1` and again to `2.0.0-rc.7`/`rc.1`.
`bun run typecheck` and the functionality gates passed, but **3 WebSocket tests
failed** each time (`ws open failed`, `ws error` in
`packages/http/src/websocket/websocket.test.ts`). To rule out a Kwiva wrapper
bug we ran a minimal standalone probe on rc.7: `new Elysia().use(websocket())`
with one `.ws()` route, no Kwiva code. The client reported `Expected 101 status
code` and closed with 1002; the same probe on `2.0.0-beta.30` opens and
receives messages. The failure is therefore in the engine RC against Bun 1.4,
not in Kwiva's WebSocket mounting. Both upgrades were reverted;
`bun test packages/http` is green again on `2.0.0-beta.30`.

## Decision

D1 — Pin `elysia@2.0.0-beta.30` / `@elysia/openapi@2.0.0-beta.4` for the v1
pre-release, with this **signed risk acceptance**.

D2 — The upgrade trigger is: a **stable `elysia@2.x`** plus a stable compatible
`@elysia/openapi`, verified by `bun run ci` (including WebSocket tests) and the
Kwiva benchmark harness. An RC may be retried only with the same verification.

D3 — Engine types remain sealed (`test/functionality/engine-imports.test.ts`)
and no engine type leaks through `@kwivajs/http`'s public barrel (coding standard
rule 3). The risk is operational, not an API-contract breach.

## Consequences

- No beta-free claim in v1 release notes; the pin is disclosed.
- Any Elysia upgrade is an ADR-gated, fully verified batch — not a routine bump.
- Contributors must re-run WebSocket tests on every Elysia-related change.
