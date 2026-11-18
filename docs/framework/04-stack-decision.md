# 04 — Stack decision

Kwiva builds on engines only where outsourcing beats in-house work, and wraps
every engine so app code and the rest of the framework stay on the factory
surface. Each engine choice is an accepted ADR.

## The stack

| Area                                         | Engine                                                                         | Wrapper package                 | ADR                             |
| -------------------------------------------- | ------------------------------------------------------------------------------ | ------------------------------- | ------------------------------- |
| HTTP server / framework + routes             | Elysia v2 (beta line until stable)                                             | `@kwiva/http`                   | ADR-0011                        |
| Route contract validation                    | Valibot (Standard Schema; Zod permitted)                                       | `@kwiva/http`, app-facing       | ADR-0011                        |
| WebSocket transport                          | Elysia `.ws()` (Bun native WS)                                                 | `@kwiva/http`                   | ADR-0011                        |
| Client transport (HTTP + WS)                 | Eden Treaty                                                                    | `@kwiva/client`                 | ADR-0012                        |
| Client data cache                            | TanStack Query v5                                                              | `@kwiva/client`                 | ADR-0012                        |
| Query builder, schema builder, introspection | Kysely                                                                         | `@kwiva/data`                   | ADR-0010                        |
| Dev/test database                            | PGLite (embedded Postgres)                                                     | `@kwiva/data`                   | ADR-0010                        |
| Production database (Postgres)               | Bun.SQL (Bun native client)                                                    | `@kwiva/data`                   | ADR-0010                        |
| Full-text search                             | Postgres FTS (`tsvector` + GIN, `websearch_to_tsquery`)                        | `@kwiva/data` + `@kwiva/search` | ADR-0020                        |
| Cache / KV store                             | Keyv v6 (`@keyv/sqlite`, optional redis/postgres adapters)                     | `@kwiva/core`                   | ADR-0019                        |
| File storage                                 | files-sdk v3 (`local`, `memory`, `s3`, `gcs`, `azure`, `vercel-blob` adapters) | `@kwiva/storage`                | ADR-0018                        |
| Agent tools                                  | MCP v2 (`@modelcontextprotocol/server`)                                        | `@kwiva/mcp`                    | ADR-0021                        |
| Structured logging                           | evlog                                                                          | `@kwiva/core`                   | ADR-0004                        |
| Toolchain (dev/build/test)                   | Bun-native dev server, build, `bun test`                                       | `@kwiva/cli`                    | —                               |
| Auth / identity / policies                   | auth core                                                                      | `@kwiva/auth`                   | scheduled with the auth phase   |
| Background queue                             | queue core                                                                     | `@kwiva/jobs`                   | scheduled with the jobs phase   |
| Event bus                                    | broker core                                                                    | `@kwiva/events`                 | scheduled with the events phase |
| Scheduled tasks                              | scheduler core                                                                 | `@kwiva/tasks`                  | scheduled with the tasks phase  |

Engines without an ADR yet are listed as _scheduled_: they land inside their
wrapper with an ADR as part of the implementing milestone, per ADR-0009.

## Why these engines

- **Elysia** — one Bun-first engine serves HTTP, routes, validation hooks,
  and WebSocket on the standard `Request`/`Response` edge, so dev, test, and
  production stay the same model and the pipeline keeps platform semantics
  (ADR-0011). Bun remains the runtime beneath it.
- **Valibot** — route contracts are app-facing Standard Schema, Valibot by
  default; the validator stays engine-neutral, so it can change without
  touching the server (ADR-0011).
- **Eden Treaty + TanStack Query** — the client's typed transport consumes the
  server's route types with no codegen, and the data hooks ride a request
  cache with shared keys and invalidation — both sealed behind
  `@kwiva/client` (ADR-0012).
- **Kysely + PGLite + Bun.SQL** — Kysely compiles the framework's fluent model
  queries to typed SQL and drives schema building and introspection; both the
  dev/test database (PGLite, embedded Postgres, zero setup) and the production
  database (Bun.SQL against a real Postgres) speak the same dialect, so dev,
  test, and production run identical SQL and migrations (ADR-0010).
- **Postgres FTS** — both supported drivers are Postgres, so search is a
  stored generated `tsvector` column plus a GIN index in the only SQL-writing
  package, `@kwiva/data`; `@kwiva/search` stays engine-free (config,
  validation, `searchAcross`, reindex CLI). No second index server and no new
  import site (ADR-0020, ADR-0022).
- **Keyv v6** — one small store abstraction with dynamic adapters (memory by
  default, sqlite/file for dev persistence, optional redis/postgres) gives
  `@kwiva/core` TTL, namespaces, and serialization without leaking store types
  into app code; tags, single-flight, and tenant prefixes stay Kwiva facade
  code (ADR-0019).
- **files-sdk v3** — one web-standard file API over many providers, with
  presigned URLs, normalized error codes, and an in-memory adapter; sealed in
  `@kwiva/storage` so app code sees disks and Kwiva-owned types, not provider
  SDKs (ADR-0018).
- **MCP v2** — `@modelcontextprotocol/server` is the current standard for
  agent/tool discovery; sealed in `@kwiva/mcp`, it reuses the app's route
  validators, abilities, and tenant scope instead of a second authorization
  path (ADR-0021).
- **evlog** — structured, leveled, context-aware logging with negligible
  overhead, wrapped once where every package can share it (ADR-0004).
- **Bun-native toolchain** — the `kwiva` CLI drives the dev server, the
  production build, and tests, so aliases, `@kwiva/*` resolution, and JSX
  handling are declared once.

## What stays in-house

Rendering, routing ergonomics, the request pipeline, session transport, cache
invalidation, generators, and configuration are framework code: they define the
experience and are built on the factory surface.

## Engine rules

- One engine, one wrapper package, one import site (ADR-0009).
- The wrapper exports the framework surface only; engine types leak into app
  code.
- New engines require a wrapper package and an ADR before they are usable.
- The engine-seal gate (`test/functionality/engine-imports.test.ts`) fails the
  build if any engine appears outside its wrapper.
