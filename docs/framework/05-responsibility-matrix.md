# 05 — Responsibility matrix

The responsibility matrix states, engine by engine and package by package, who
owns what. It is the living map for the stack decision (`04-stack-decision.md`)
and the seal rule (ADR-0009).

## Engine ownership

| Engine         | Owner package   | Owning concern                                                                                                                     |
| -------------- | --------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| Elysia         | `@kwiva/http`   | HTTP server, route compilation, validation hooks (`onParse`), lifecycle, WebSocket via `.ws()` (ADR-0011).                         |
| Eden Treaty    | `@kwiva/client` | Typed transport over the app's routes: HTTP calls and the WebSocket link (ADR-0012).                                               |
| TanStack Query | `@kwiva/client` | Client cache behind the data hooks: keyed queries, invalidation, rehydration (ADR-0012).                                           |
| Kysely         | `@kwiva/data`   | Query compilation, schema builder, transactions, introspection, migrations/drift — the only SQL compiler (ADR-0010).               |
| PGLite         | `@kwiva/data`   | Dev/test database: embedded Postgres, file-persisted in dev, in-memory in tests (ADR-0010).                                        |
| Bun.SQL        | `@kwiva/data`   | Production database: Bun's native Postgres client behind a vendored Kysely dialect — pooling, savepoints, typed errors (ADR-0010). |
| evlog          | `@kwiva/core`   | Logger: levels, structured output, child/context loggers, redaction (ADR-0004).                                                    |
| auth core      | `@kwiva/auth`   | Identity store, password/verifier handling, session tokens, OAuth connectors, policy evaluation.                                   |
| queue core     | `@kwiva/jobs`   | Job persistence, worker dispatch, retries, concurrency.                                                                            |
| broker core    | `@kwiva/events` | Event publish/subscribe, outbox, consumer dispatch.                                                                                |
| scheduler core | `@kwiva/tasks`  | Cron/schedule evaluation, task execution, CLI wiring.                                                                              |

`@kwiva/core`, `@kwiva/ui`, and `@kwiva/cli`
own **framework code**, not engines — except `@kwiva/core`, which owns evlog,
and `@kwiva/client`, which owns Eden and TanStack Query (ADR-0012).

## Package responsibility

| Package         | Owns                                                                                                                        | Public factories                                      | Depends on         |
| --------------- | --------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------- | ------------------ |
| `@kwiva/core`   | app kernel, context types, lifecycle records, errors, logger, model IR, hooks contract, `src/config/*.ts` discovery/loading | `defineApp`, `defineConfig`, `loadConfig`             | —                  |
| `@kwiva/http`   | server, router, pipeline, sessions transport                                                                                | `defineController`, `defineMiddleware`, `defineRoute` | core, data         |
| `@kwiva/data`   | models, repositories, migrations, seeders                                                                                   | `defineModel`, `defineMigration`, `defineSeeder`      | core               |
| `@kwiva/auth`   | identity, sessions, policies                                                                                                | `definePolicy`, `requireAuth` guard                   | core, http, data   |
| `@kwiva/client` | typed client singleton, data hooks                                                                                          | `client` + hooks (config-built, ADR-0013)             | core, http, auth   |
| `@kwiva/ui`     | pages, layout components, rendering pipeline                                                                                | `definePage`                                          | core, http, client |
| `@kwiva/jobs`   | queued jobs, workers                                                                                                        | `defineJob`                                           | core, data         |
| `@kwiva/events` | domain events, bus                                                                                                          | `defineEvent`                                         | core               |
| `@kwiva/tasks`  | scheduled + console tasks                                                                                                   | `defineTask`                                          | core, data         |
| `@kwiva/mail`   | mailables, transports                                                                                                       | `defineMail`                                          | core               |
| `@kwiva/cli`    | commands, generators, dev/build/test toolchain                                                                              | (entry point)                                         | core, http, data   |

## Boundary rules

- An engine appears exactly once in the matrix; its import site is its owner.
- A factory is owned by exactly one package and is exported once.
- Cross-package constants that would otherwise sit in a package for convenience
  move to the lowest common package (`@kwiva/core` first), keeping the graph
  acyclic (ADR-0009).
- Scheduled engines enter the matrix with their ADR in the implementing
  milestone; until then their features are scaffolding hidden behind
  placeholder surfaces so app code is unaffected.
