# 05 — Responsibility matrix

The responsibility matrix states, engine by engine and package by package, who
owns what. It is the living map for the stack decision (`04-stack-decision.md`)
and the seal rule (ADR-0009).

## Engine ownership

| Engine                            | Owner package                  | Owning concern                                                                                                                                       |
| --------------------------------- | ------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| Elysia                            | `@kwiva/http`                  | HTTP server, route compilation, validation hooks (`onParse`), lifecycle, WebSocket via `.ws()` (ADR-0011).                                           |
| Eden Treaty                       | `@kwiva/client`                | Typed transport over the app's routes: HTTP calls and the WebSocket link (ADR-0012).                                                                 |
| TanStack Query                    | `@kwiva/client`                | Client cache behind the data hooks: keyed queries, invalidation, rehydration (ADR-0012).                                                             |
| Kysely                            | `@kwiva/data`                  | Query compilation, schema builder, transactions, introspection, migrations/drift — the only SQL compiler (ADR-0010).                                 |
| PGLite                            | `@kwiva/data`                  | Dev/test database: embedded Postgres, file-persisted in dev, in-memory in tests (ADR-0010).                                                          |
| Bun.SQL                           | `@kwiva/data`                  | Production database: Bun's native Postgres client behind a vendored Kysely dialect — pooling, savepoints, typed errors (ADR-0010).                   |
| evlog                             | `@kwiva/core`                  | Logger: levels, structured output, child/context loggers, redaction (ADR-0004).                                                                      |
| Keyv v6                           | `@kwiva/core`                  | Cache/KV store adapters (memory, sqlite/file, optional redis/postgres); only `src/store/keyv-adapter.ts` imports `keyv`/`@keyv/*` (ADR-0019).        |
| files-sdk v3                      | `@kwiva/storage`               | Disks API over 49 providers; only `src/storage/files-adapter.ts` imports `files-sdk*` and provider peers (ADR-0018).                                 |
| `@modelcontextprotocol/server` v2 | `@kwiva/mcp`                   | MCP v2 server/transport; only `src/mcp/mcp-adapter.ts` imports `@modelcontextprotocol/*` (ADR-0021).                                                 |
| Postgres FTS                      | `@kwiva/data`, `@kwiva/search` | Not an engine import: `tsvector`/GIN SQL lives in `@kwiva/data`; config, validation, `searchAcross`, and reindex live in `@kwiva/search` (ADR-0020). |
| auth core                         | `@kwiva/auth`                  | Identity store, password/verifier handling, session tokens, OAuth connectors, policy evaluation.                                                     |
| queue core                        | `@kwiva/jobs`                  | Job persistence, worker dispatch, retries, concurrency.                                                                                              |
| broker core                       | `@kwiva/events`                | Event publish/subscribe, outbox, consumer dispatch.                                                                                                  |
| scheduler core                    | `@kwiva/tasks`                 | Cron/schedule evaluation, task execution, CLI wiring.                                                                                                |
| OpenWorkflow                      | `@kwiva/workflows`             | Durable workflow state machine, step replay, signals, workers and Postgres backend; only `src/engine/` imports it (ADR-0140).                        |

`@kwiva/core`, `@kwiva/ui`, and `@kwiva/cli`
own **framework code**, not engines — except `@kwiva/core`, which owns evlog
and Keyv, and `@kwiva/client`, which owns Eden and TanStack Query (ADR-0012).
`@kwiva/storage` owns files-sdk, `@kwiva/mcp` owns the MCP server, and
Postgres FTS is SQL in `@kwiva/data` rather than an imported engine.

## Package responsibility

| Package            | Owns                                                                                                                                                    | Public factories                                                                  | Depends on                                                        |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- | ----------------------------------------------------------------- |
| `@kwiva/core`      | app kernel, context types, lifecycle records, errors, logger, model IR (incl. additive `search`), cache/KV facades, `src/config/*.ts` discovery/loading | `defineApp`, `defineConfig`, `loadConfig`, `getCache`, `getKv`                    | —                                                                 |
| `@kwiva/http`      | server, router, pipeline, sessions transport                                                                                                            | `defineController`, `defineMiddleware`, `defineRoute`                             | core, data                                                        |
| `@kwiva/data`      | models, repositories, migrations, seeders                                                                                                               | `defineModel`, `defineMigration`, `defineSeeder`                                  | core                                                              |
| `@kwiva/auth`      | identity, sessions, policies                                                                                                                            | `definePolicy`, `requireAuth` guard                                               | core, http, data                                                  |
| `@kwiva/client`    | typed client singleton, data hooks                                                                                                                      | `client` + hooks (config-built, ADR-0013)                                         | core, http, auth                                                  |
| `@kwiva/ui`        | pages, layout components, rendering pipeline                                                                                                            | `definePage`                                                                      | core, http, client                                                |
| `@kwiva/jobs`      | queued jobs, workers                                                                                                                                    | `defineJob`                                                                       | core, data                                                        |
| `@kwiva/events`    | domain events, bus                                                                                                                                      | `defineEvent`                                                                     | core                                                              |
| `@kwiva/tasks`     | scheduled + console tasks                                                                                                                               | `defineTask`                                                                      | core, data                                                        |
| `@kwiva/mail`      | mailables, transports                                                                                                                                   | `defineMail`                                                                      | core                                                              |
| `@kwiva/storage`   | files-sdk disks API, `StorageConfig`/`Disk`, `assetUrl()`, fakes + assertions                                                                           | (facade: `storage`, `initStorage`, `getStorage`, `assetUrl`)                      | core                                                              |
| `@kwiva/search`    | search config validation, federated search, reindex                                                                                                     | `validateSearchConfig`, `searchAcross`                                            | core, data                                                        |
| `@kwiva/mcp`       | MCP v2 server/tools, config section, model/controller tool generation                                                                                   | `defineMcpTool`, `registerMcpTool`, `createMcpFetch`, `server` subpath            | core, http, auth, data                                            |
| `@kwiva/workflows` | durable workflows, explicit runtime, worker, in-memory test backend                                                                                     | `defineWorkflow`                                                                  | core                                                              |
| `@kwiva/cli`       | commands, generators, dev/build/test toolchain                                                                                                          | (entry point)                                                                     | core, http, data, storage, search, mcp, testing, workflows        |
| `@kwiva/testing`   | in-process app harness, shared boot seam, DB-per-test lifecycle                                                                                         | `withApp`, `createTestClient`, `bootAppFromRoot` (harness functions — no factory) | core, data, http, auth, ui, client, jobs, events, mail, workflows |

## Boundary rules

- An engine appears exactly once in the matrix; its import site is its owner.
- A factory is owned by exactly one package and is exported once.
- Cross-package constants that would otherwise sit in a package for convenience
  move to the lowest common package (`@kwiva/core` first), keeping the graph
  acyclic (ADR-0009).
- Scheduled engines enter the matrix with their ADR in the implementing
  milestone; until then their features are scaffolding hidden behind
  placeholder surfaces so app code is unaffected.
