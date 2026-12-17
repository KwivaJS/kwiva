# v1.0 feature scope

> P0 foundational · P1 essential · P2 valuable but deferrable · P3 future.
> Each item: purpose, owner, dependencies, API, complexity (S/M/L/XL), acceptance.

## P0 — Foundational (correctness and architectural integrity)

| ID    | Feature                              | Owner     | Deps         | API                                    | Cx  | Acceptance                                           |
| ----- | ------------------------------------ | --------- | ------------ | -------------------------------------- | --- | ---------------------------------------------------- |
| P0-01 | HTTP kernel on Bun with one dispatch | http      | core         | `createHttpServer`, `listen`, `handle` | L   | ping ≤1.15× bare Bun; 404/405; all route tests green |
| P0-02 | Compiled router (static map + radix) | http      | P0-01        | internal                               | M   | precedence tests; ≤100 ns/op worst case              |
| P0-03 | One context per request              | http      | P0-01        | `ctx`                                  | M   | 1 object, 0 closures, 0 unused Response              |
| P0-04 | Middleware runner + scopes           | http      | P0-03        | `defineMiddleware`                     | M   | 3-mw ≤10% overhead; ordering tests                   |
| P0-05 | Standard Schema validation phases    | http      | P0-03        | route `input`                          | M   | Valibot/Zod parity; field errors                     |
| P0-06 | Error boundary + contract            | core/http | P0-01        | `KwivaError`                           | S   | one shape on every path                              |
| P0-07 | Runtime scope (one ALS)              | core      | —            | `runWithScope`                         | M   | nested restore; measured cost                        |
| P0-08 | Resource stack + safe shutdown       | core      | P0-07        | `app.close`                            | M   | idempotent; aggregates failures                      |
| P0-09 | Provider registry + lifetimes        | core      | P0-07        | `defineProvider`                       | L   | two isolated apps; typed overrides                   |
| P0-10 | Kernel lifecycle + `createApp`       | core      | P0-09        | `defineApp`, `createApp`               | L   | state machine; boot/dispose tests                    |
| P0-11 | Module visibility                    | core      | P0-09        | `defineModule`                         | M   | unexported provider is a boot error                  |
| P0-12 | Data engine foundation               | data      | core         | `defineModel`, `query`                 | XL  | PGlite integration; no engine types                  |
| P0–13 | Postgres dialect + error map         | data      | P0-12        | internal                               | M   | driver errors → Kwiva codes                          |
| P0-14 | Transactions + afterCommit           | data      | P0-13        | `transaction`                          | M   | savepoints; callbacks once                           |
| P0-15 | Migration ledger                     | data      | P0-13        | `migrate*`                             | M   | fresh migrate, all-or-nothing rollback               |
| P0-16 | Type-test gate                       | tooling   | P0-01, P0-12 | `*.type-test.ts`                       | M   | positive + negative in CI                            |

## P1 — Essential v1.0

| ID    | Feature                                                            | Owner        | Cx  | Acceptance                     |
| ----- | ------------------------------------------------------------------ | ------------ | --- | ------------------------------ |
| P1-01 | Controller/contract/manifest/OpenAPI                               | http         | L   | generated spec matches routes  |
| P1-02 | Route groups, guards, named groups, reverse URL                    | http         | M   | unit tests                     |
| P1-03 | WebSocket with the same pipeline                                   | http         | L   | HTTP/WS auth parity            |
| P1-04 | SSE + stream helpers                                               | http         | S   | cleanup and heartbeat tests    |
| P1-05 | Relations (belongsTo/hasMany/manyToMany) complete                  | data         | L   | zero N+1; constraint tests     |
| P1-06 | Pivot API                                                          | data         | M   | attach/detach/sync             |
| P1-07 | Real migration diff                                                | data         | L   | applies twice safely           |
| P1-08 | Search (Postgres FTS)                                              | data         | M   | rank/headline; index generated |
| P1-09 | Auth sessions + middleware + policies                              | auth         | L   | cookie flags; policy matrix    |
| P1-10 | One authorization precedence                                       | auth         | M   | HTTP/MCP/panel parity          |
| P1-11 | Events (instance bus, queued listeners via jobs)                   | events       | M   | fake + afterCommit             |
| P1-12 | Jobs (async engine, worker leases, retries, scheduler)             | jobs         | XL  | durable integration            |
| P1-13 | pg-boss adapter                                                    | jobs-pg-boss | M   | multi-process test             |
| P1-14 | Mail via jobs + transports                                         | mail         | M   | queue + SMTP + fake            |
| P1-15 | Storage with full key guards                                       | storage      | M   | traversal tests                |
| P1-16 | Cache/KV instance-scoped + driver suite                            | core         | L   | isolation + driver contract    |
| P1-17 | Typed client + route codegen                                       | client/cli   | L   | type tests; WS hooks           |
| P1-18 | Testing harness + fakes                                            | testing      | L   | no port; leak assertions       |
| P1-19 | CLI: new/dev/build/serve/test/make/migrate/route:list/about/doctor | cli          | XL  | scaffold + packed verify       |
| P1-20 | OpenAPI + API reference generation                                 | http/cli     | M   | drift gate                     |
| P1-21 | Examples: minimal, api, modular, saas                              | examples     | L   | typecheck + test in CI         |
| P1-22 | Migration guide + changesets                                       | tooling      | M   | every break documented         |

## P2 — Valuable but deferrable

- Panel product completeness (persistence, actions, notifications).
- UI-kit polish and test coverage.
- UI single SSR pipeline (if it risks v1).
- Workflows as a jobs capability.
- REST auto-generation (only after the parser is correct).
- Morph relations / through.
- Build-time route manifest generation.
- HTTP caching helpers (ETag, conditional requests).
- Compression presets.
- Multi-tenant membership model.

## P3 — Future

- Additional database dialects (SQLite, MySQL).
- Read replicas.
- Workers for CPU-bound work.
- Third-party plugin distribution.
- HTTP/3 / Bun feature adoption.
- Redis queue/cache adapters.
- Distributed scheduler leader election.
- AI/agent integrations.

## Scope discipline

v1 ships when every P0 and P1 item is complete and no P0/P1 package contains a
stub. A half-implemented P2 is removed from the release rather than shipped.
