# 05 — Responsibility matrix

The responsibility matrix states, engine by engine and package by package, who
owns what. It is the living map for the stack decision (`04-stack-decision.md`)
and the seal rule (ADR-0009).

## Engine ownership

| Engine                            | Owner package        | Owning concern                                                                                                                                |
| --------------------------------- | -------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| Elysia                            | `@kwivajs/http`      | HTTP server, route compilation, validation hooks (`onParse`), lifecycle, WebSocket via `.ws()` (ADR-0011).                                    |
| Eden Treaty                       | `@kwivajs/client`    | Typed transport over the app's routes: HTTP calls and the WebSocket link (ADR-0012).                                                          |
| TanStack Query                    | `@kwivajs/client`    | Client cache behind the data hooks: keyed queries, invalidation, rehydration (ADR-0012).                                                      |
| Kysely                            | `@kwivajs/data`      | Query compilation, schema builder, transactions, introspection, migrations/drift — the only SQL compiler (ADR-0010).                          |
| PGLite                            | `@kwivajs/data`      | Dev/test database: embedded Postgres, file-persisted in dev, in-memory in tests (ADR-0010).                                                   |
| Bun.SQL                           | `@kwivajs/data`      | Production database: Bun's native Postgres client behind a vendored Kysely dialect — pooling, savepoints, typed errors (ADR-0010).            |
| evlog                             | `@kwivajs/core`      | Logger: levels, structured output, child/context loggers, redaction (ADR-0004).                                                               |
| Keyv v6                           | `@kwivajs/core`      | Cache/KV store adapters (memory, sqlite/file, optional redis/postgres); only `src/store/keyv-adapter.ts` imports `keyv`/`@keyv/*` (ADR-0019). |
| files-sdk v3                      | `@kwivajs/storage`   | Disks API over 49 providers; only `src/storage/files-adapter.ts` imports `files-sdk*` and provider peers (ADR-0018).                          |
| `@modelcontextprotocol/server` v2 | `@kwivajs/mcp`       | MCP v2 server/transport; only `src/mcp/mcp-adapter.ts` imports `@modelcontextprotocol/*` (ADR-0021).                                          |
| Postgres FTS                      | `@kwivajs/data`      | Not an engine import: `tsvector`/GIN SQL, config validation, `searchAcross`, and reindex all live in `@kwivajs/data` (ADR-0020).              |
| auth core                         | `@kwivajs/auth`      | Identity store, password/verifier handling, session tokens, OAuth connectors, policy evaluation.                                              |
| queue core                        | `@kwivajs/jobs`      | Job persistence, worker dispatch, retries, concurrency.                                                                                       |
| broker core                       | `@kwivajs/events`    | Event publish/subscribe, outbox, consumer dispatch.                                                                                           |
| scheduler core                    | `@kwivajs/tasks`     | Cron/schedule evaluation, task execution, CLI wiring.                                                                                         |
| OpenWorkflow                      | `@kwivajs/workflows` | Durable workflow state machine, step replay, signals, workers and Postgres backend; only `src/engine/` imports it (ADR-0140).                 |

`@kwivajs/core`, `@kwivajs/ui`, and `@kwivajs/cli`
own **framework code**, not engines — except `@kwivajs/core`, which owns evlog
and Keyv, and `@kwivajs/client`, which owns Eden and TanStack Query (ADR-0012).
`@kwivajs/storage` owns files-sdk, `@kwivajs/mcp` owns the MCP server, and
Postgres FTS is SQL in `@kwivajs/data` rather than an imported engine.

## Package responsibility

| Package              | Owns                                                                                                                                                    | Public factories                                                                  | Depends on                                                        |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- | ----------------------------------------------------------------- |
| `@kwivajs/core`      | app kernel, context types, lifecycle records, errors, logger, model IR (incl. additive `search`), cache/KV facades, `src/config/*.ts` discovery/loading | `defineApp`, `defineConfig`, `loadConfig`, `getCache`, `getKv`                    | —                                                                 |
| `@kwivajs/http`      | server, router, pipeline, sessions transport                                                                                                            | `defineController`, `defineMiddleware`, `defineRoute`                             | core, data                                                        |
| `@kwivajs/data`      | models, repositories, migrations, seeders, FTS config/searchAcross/reindex                                                                              | `defineModel`, `defineMigration`, `defineSeeder`                                  | core                                                              |
| `@kwivajs/auth`      | identity, sessions, policies                                                                                                                            | `definePolicy`, `requireAuth` guard                                               | core, http, data                                                  |
| `@kwivajs/client`    | typed client singleton, data hooks                                                                                                                      | `client` + hooks (config-built, ADR-0013)                                         | core, http, auth                                                  |
| `@kwivajs/ui`        | pages, layout components, rendering pipeline                                                                                                            | `definePage`                                                                      | core, http, client                                                |
| `@kwivajs/jobs`      | queued jobs, workers                                                                                                                                    | `defineJob`                                                                       | core, data                                                        |
| `@kwivajs/events`    | domain events, bus                                                                                                                                      | `defineEvent`                                                                     | core                                                              |
| `@kwivajs/tasks`     | scheduled + console tasks                                                                                                                               | `defineTask`                                                                      | core, data                                                        |
| `@kwivajs/mail`      | mailables, transports                                                                                                                                   | `defineMail`                                                                      | core                                                              |
| `@kwivajs/storage`   | files-sdk disks API, `StorageConfig`/`Disk`, `assetUrl()`, fakes + assertions                                                                           | (facade: `storage`, `initStorage`, `getStorage`, `assetUrl`)                      | core                                                              |
| `@kwivajs/mcp`       | MCP v2 server/tools, config section, model/controller tool generation                                                                                   | `defineMcpTool`, `registerMcpTool`, `createMcpFetch`, `server` subpath            | core, http, auth, data                                            |
| `@kwivajs/workflows` | durable workflows, explicit runtime, worker, in-memory test backend                                                                                     | `defineWorkflow`                                                                  | core                                                              |
| `@kwivajs/cli`       | commands, generators, dev/build/test toolchain                                                                                                          | (entry point)                                                                     | core, http, data, storage, mcp, testing, workflows                |
| `@kwivajs/testing`   | in-process app harness, shared boot seam, DB-per-test lifecycle                                                                                         | `withApp`, `createTestClient`, `bootAppFromRoot` (harness functions — no factory) | core, data, http, auth, ui, client, jobs, events, mail, workflows |

## Boundary rules

- An engine appears exactly once in the matrix; its import site is its owner.
- A factory is owned by exactly one package and is exported once.
- Cross-package constants that would otherwise sit in a package for convenience
  move to the lowest common package (`@kwivajs/core` first), keeping the graph
  acyclic (ADR-0009).
- Scheduled engines enter the matrix with their ADR in the implementing
  milestone; until then their features are scaffolding hidden behind
  placeholder surfaces so app code is unaffected.
