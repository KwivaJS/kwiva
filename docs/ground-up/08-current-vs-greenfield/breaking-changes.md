# Breaking changes

> Every intended break from the current API, with the replacement and migration note.
> Severity: **High** (app code must change), **Medium** (some apps), **Low** (uncommon).

## Core / kernel

| #    | Old                                             | New                                   | Sev    | Note                                          |
| ---- | ----------------------------------------------- | ------------------------------------- | ------ | --------------------------------------------- |
| B-01 | `createKernel()`                                | `createApp()`                         | High   | Kernel is an instance with lifecycle methods. |
| B-02 | `bootAppFromRoot()` in `@kwivajs/testing/boot`  | `bootApp()` in `@kwivajs/core/kernel` | High   | Testing is no longer the boot seam.           |
| B-03 | `AppContext.decorate` / `resolve` string bags   | typed `AppState` via augmentation     | Medium | No string-keyed context.                      |
| B-04 | `RequestContext.context`                        | `RequestContext.app`                  | Medium | Rename for clarity.                           |
| B-05 | `defineService(factory)` returning `{ create }` | `defineService({ inject, use })`      | High   | Explicit dependencies.                        |
| B-06 | Service name bound in a global WeakMap          | provider token identity               | High   | No global names.                              |
| B-07 | `getCache()` / `initCache()` / `resetCache()`   | `app.cache` or `Cache` provider       | High   | Instance-scoped.                              |
| B-08 | `getKv()` / `initKv()` / `resetKv()`            | `app.kv` or `Kv` provider             | High   | Instance-scoped.                              |
| B-09 | `configureDatabase()` shim                      | app-owned database handle             | High   | Removed.                                      |
| B-10 | `getPglite()` ambient pointer                   | database handle owned by instance     | Medium | Removed.                                      |

## HTTP

| #    | Old                                                         | New                                 | Sev    | Note                          |
| ---- | ----------------------------------------------------------- | ----------------------------------- | ------ | ----------------------------- |
| B-11 | `getElysia()` public                                        | removed                             | High   | No engine access.             |
| B-12 | `@kwivajs/http` re-exports data/events surfaces             | moved to owning packages            | Medium | Import from the owner.        |
| B-13 | `mountAutoRoutes()` in http                                 | `api.resource(Model)` or data-owned | High   | HTTP stops depending on data. |
| B-14 | Wrong method → 404                                          | 405 with `Allow`                    | Low    | Correctness.                  |
| B-15 | Output validation always on                                 | off in production by default        | Medium | Opt-in per route.             |
| B-16 | Middleware next semantics with per-step closure             | same contract, compiled runner      | Low    | Behavior preserved.           |
| B-17 | WebSocket routes skipping auth/permissions                  | same pipeline as HTTP               | High   | Security fix.                 |
| B-18 | `ctx.ip` from headers regardless of `trustProxy`            | socket address unless trusted       | High   | Security fix.                 |
| B-19 | Async iterables always become SSE                           | explicit `ctx.stream` / declared    | Medium | Predictability.               |
| B-20 | Route `beforeHandle` short-circuit bypassing staged headers | consistent header merge             | Low    | Correctness.                  |

## Data / ORM

| #    | Old                                                                | New                          | Sev    | Note                         |
| ---- | ------------------------------------------------------------------ | ---------------------------- | ------ | ---------------------------- |
| B-21 | `createRepository` public                                          | internal (or documented)     | Medium | Reduce surface.              |
| B-22 | Incomplete relation kinds silently accepted                        | complete or removed from DSL | High   | No silent gaps.              |
| B-23 | `migrateGenerate` additive-only                                    | real diff                    | Medium | Review generated migrations. |
| B-24 | Auto-REST parser behavior (operators, OR grouping, unscoped count) | corrected or removed         | High   | Security/correctness.        |
| B-25 | `audit` columns declared but unused                                | implemented or removed       | Low    | No dead options.             |
| B-26 | `beforeFind`/`afterFind` declared but never fired                  | implemented or removed       | Low    | No dead hooks.               |

## Background

| #    | Old                                    | New                       | Sev    | Note                  |
| ---- | -------------------------------------- | ------------------------- | ------ | --------------------- |
| B-27 | Synchronous `QueueEngine`              | async contract            | High   | Adapters must update. |
| B-28 | Process-global default queue engine    | app-owned engine          | High   | Instance isolation.   |
| B-29 | Events' private retry loop             | queued listeners via jobs | Medium | One retry policy.     |
| B-30 | `@kwivajs/workflows` in the v1 runtime | experimental/deferred     | Medium | Not in v1 criteria.   |

## Auth / products

| #    | Old                                                 | New                        | Sev    | Note                             |
| ---- | --------------------------------------------------- | -------------------------- | ------ | -------------------------------- |
| B-31 | `BetterAuthInstance` / `BetterAuthOptions` exported | Kwiva-owned types only     | Medium | Seal.                            |
| B-32 | Global policy registry                              | module-scoped registry     | Medium | Isolation.                       |
| B-33 | `auth.authorization.policies` silently ignored      | applied or removed         | Low    | Correctness.                     |
| B-34 | Two SSR pipelines (`renderPage`, `renderRoute`)     | one pipeline               | Medium | Remove the legacy path.          |
| B-35 | Panel writes generated pages into `src/` at boot    | build-time generation only | High   | Never mutate an app during boot. |
| B-36 | Storage recording on by default                     | off by default             | Low    | Memory safety.                   |

## Tooling

| #    | Old                                  | New                               | Sev    | Note                   |
| ---- | ------------------------------------ | --------------------------------- | ------ | ---------------------- |
| B-37 | `config:cache` write-only            | actually used by boot, or removed | Medium | No inert features.     |
| B-38 | `panel:build` / `panel:doctor` stubs | implemented or removed            | Low    | No stubs in a release. |

## What does not break

- `defineApp`, `defineController`, `defineModel`, `definePolicy`, `defineJob`,
  `defineEvent`, `defineMail`, `defineMcpTool`, `definePage` names.
- The `defineX` + `make:` convention.
- Engine seals and the acyclic graph.
- The Standard Schema validation seam.
- The model IR's additive contract (only additive changes).
