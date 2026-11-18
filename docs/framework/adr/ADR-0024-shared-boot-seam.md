---
title: ADR-0024 — shared boot seam in @kwiva/testing
status: Accepted
date: 2026-11-17
scope: @kwiva/testing, @kwiva/cli
---

# ADR-0024 — shared boot seam in @kwiva/testing

## Context

`kwiva dev` and the in-process test harness both need the same orchestration:
load `src/config/*.ts`, configure the database, `assembleApp` discovery,
register policies, mount controllers + pages (with layouts) + WS routes, and
produce an `AppServer`. Duplicating it in `@kwiva/cli` and a new test package
would drift. The package graph rules (ADR-0009) rule out the obvious homes:

- `@kwiva/core` is the root and has zero `@kwiva/*` dependencies — it cannot
  import the HTTP/UI boot pieces.
- `@kwiva/http` depends on `@kwiva/events`; adding `@kwiva/ui` would close a
  cycle because `@kwiva/ui` already depends on `@kwiva/http`.
- nothing may depend on `@kwiva/cli` (graph gate), so the seam cannot live
  there and be consumed by a test package.

Only a package _below_ `cli` that can depend on the whole framework remains,
and the archived repository already had `@kwiva/cli → @kwiva/testing` as a
declared dependency.

## Decision

`@kwiva/testing` owns the boot orchestration as a dedicated subpath,
`@kwiva/testing/boot` → `bootAppFromRoot(options): Promise<BootedRoot>`. It is
a harness seam, not an app-facing construct: no `defineX` factory and no
`make:` generator are involved (ADR-0009 is unaffected). `@kwiva/cli` calls
it from `bootDevServer` and adds the only new graph edge, `@kwiva/cli →
@kwiva/testing`. `withApp` calls the same function with `configureDb: false`
because it owns the fresh-PGLite-per-test lifecycle itself.

## Consequences

- One source of truth for dev/test boot; dev-specific concerns (client bundle,
  dev assets, listen + SSE reload) stay in `cli`.
- The graph remains acyclic: `testing` depends only on packages below it, and
  nothing depends on `cli`.
- The engine-seal gate is unchanged: no new engine is imported by `testing`
  (no faker, no direct PGLite/Elysia imports); fixtures use only `@kwiva/*`.
- Test helpers from owning packages (`@kwiva/data`'s `defineFactory` and
  `./testing` lifecycle, `@kwiva/jobs`' `fakeQueue`, `@kwiva/events`' fakes)
  are re-exported for ergonomics — ownership stays put.
- An app-level `bootstrap/app.ts` flow (M8) may later sit on top of this seam;
  it does not replace it.
