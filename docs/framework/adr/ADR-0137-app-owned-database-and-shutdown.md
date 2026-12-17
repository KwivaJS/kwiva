---
title: ADR-0137 — App-owned database handle and coordinated shutdown
status: Accepted
date: 2026-12-04
scope: @kwivajs/core, @kwivajs/data, @kwivajs/http, @kwivajs/testing
---

# ADR-0137 — App-owned database handle and coordinated shutdown

## Context

`data/src/dialect/kysely.ts` kept a module-level `ambient` Kysely instance set
by `configureDatabase()`. That contradicted AGENTS.md ("avoid global mutable
application state") and made two apps with different databases in one process
unsafe. `drainWaitUntil` existed in `http/src/pipeline/context.ts` but had no
runtime caller, so SIGTERM could drop pending work.

## Decision

D1 — `AppContext` gains an optional, structural `database?: DatabaseSeam`
(`core/src/context/context.ts`, rule 2: shape without behavior). Core gains no
`@kwivajs/*` dependency.

D2 — `getKysely()` in `@kwivajs/data` resolves the handle from the current
`@kwivajs/core` app-context scope (`currentContext()?.database`) first; the
process-wide `configureDatabase()` instance is a **deprecated compatibility
shim** for CLI commands, seeds and tests that run outside a kernel scope.

D3 — `bootAppFromRoot` installs the configured database handle on `appCtx` at
boot (`configureDatabaseFromConfig` returns the handle). Two boots with two
`database` config sections therefore use two independent handles.

D4 — `AppServer.shutdown()` drains all `waitUntil` tasks across requests, then
stops Elysia. `BootedRoot.shutdown()` composes: server shutdown → kernel
disposers (reverse order) → app-owned database `destroy()` (or the deprecated
shim's `closeDatabase()`).

D5 — The runtime entry points use that seam: `bootDevServer.close()` calls
`booted.shutdown()`, the generated `serve.gen.ts` routes SIGINT/SIGTERM through
it before `process.exit`, and the example servers call `server.shutdown()` on
both signals. The supervisor's SIGTERM therefore drains in-flight work before
the child exits or respawns.

## Consequences

- Model/query code is unchanged: it still calls `getKysely()`, which is now
  scope-aware. No app-facing `defineX` change and no barrel symbol added.
- Tests can assert two apps/two databases and shutdown ordering without ports.
- The shim remains until CLI commands and seed scripts are moved onto a kernel
  scope in a later release.
