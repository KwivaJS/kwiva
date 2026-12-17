---
title: ADR-0024 — shared boot seam in @kwivajs/testing
status: Accepted
date: 2026-11-17
scope: @kwivajs/testing, @kwivajs/cli
---

# ADR-0024 — shared boot seam in @kwivajs/testing

## Context

`kwiva dev` and the in-process test harness both need the same orchestration:
load `src/config/*.ts`, configure the database, `assembleApp` discovery,
register policies, mount controllers + pages (with layouts) + WS routes, and
produce an `AppServer`. Duplicating it in `@kwivajs/cli` and a new test package
would drift. The package graph rules (ADR-0009) rule out the obvious homes:

- `@kwivajs/core` is the root and has zero `@kwivajs/*` dependencies — it cannot
  import the HTTP/UI boot pieces.
- `@kwivajs/http` depends on `@kwivajs/events`; adding `@kwivajs/ui` would close a
  cycle because `@kwivajs/ui` already depends on `@kwivajs/http`.
- nothing may depend on `@kwivajs/cli` (graph gate), so the seam cannot live
  there and be consumed by a test package.

Only a package _below_ `cli` that can depend on the whole framework remains,
and the archived repository already had `@kwivajs/cli → @kwivajs/testing` as a
declared dependency.

## Decision

`@kwivajs/testing` owns the boot orchestration as a dedicated subpath,
`@kwivajs/testing/boot` → `bootAppFromRoot(options): Promise<BootedRoot>`. It is
a harness seam, not an app-facing construct: no `defineX` factory and no
`make:` generator are involved (ADR-0009 is unaffected). `@kwivajs/cli` calls
it from `bootDevServer` and adds the only new graph edge, `@kwivajs/cli →
@kwivajs/testing`. `withApp` calls the same function with `configureDb: false`
because it owns the fresh-PGLite-per-test lifecycle itself.

## Consequences

- One source of truth for dev/test boot; dev-specific concerns (client bundle,
  dev assets, listen + SSE reload) stay in `cli`.
- The graph remains acyclic: `testing` depends only on packages below it, and
  nothing depends on `cli`.
- The engine-seal gate is unchanged: no new engine is imported by `testing`
  (no faker, no direct PGLite/Elysia imports); fixtures use only `@kwivajs/*`.
- Test helpers from owning packages (`@kwivajs/data`'s `defineFactory` and
  `./testing` lifecycle, `@kwivajs/jobs`' `fakeQueue`, `@kwivajs/events`' fakes)
  are re-exported for ergonomics — ownership stays put.
- An app-level `bootstrap/app.ts` flow (M8) may later sit on top of this seam;
  it does not replace it.
