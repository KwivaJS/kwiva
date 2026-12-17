# Implementation sequence

> Dependency-aware work packages. Each is independently verifiable and leaves the
> repository green.

## Critical path

```
WP-00 → WP-01 → WP-02 → WP-03 → WP-04 → WP-05 → WP-06 → WP-07
                                                   ↘ WP-08
WP-09 → WP-10
WP-11 (after 05, 09)
WP-12 (after 01, 05)
WP-13 (after 01)
WP-14 (after 07)
WP-15 (after 14, 13)
WP-16 (after most)
WP-17 (continuous)
WP-18 (last)
```

## Packages

### WP-00 Baseline

Goal: reproducible baseline and gates.
Deliverables: working-tree snapshot, `bun run ci` status recorded, benchmark harness
in-repo, docs skeleton. Depends: none. Acceptance: the full gate result is documented.

### WP-01 Core contracts

Goal: stable primitives.
Deliverables: errors + normalization, context types, config loader/validation,
Standard Schema helpers, model IR, logger contract, collection. Depends: WP-00.
Acceptance: `@kwivajs/core` compiles with zero `@kwivajs/*` deps and its tests pass.

### WP-02 Runtime scope + resources

Goal: one ALS scope and an ownership-based disposer.
Deliverables: `RuntimeScope`, `runWithScope`, resource manager, shutdown aggregation.
Depends: WP-01. Acceptance: nested scopes restore; disposers aggregate; leak counters.

### WP-03 Providers + kernel

Goal: typed DI and lifecycle.
Deliverables: `defineProvider`, `defineService`, boot graph, request plan, overrides,
`defineApp`/`createApp`, lifecycle state machine. Depends: WP-02.
Acceptance: two app instances isolated; overrides typed; cycle errors path-printed.

### WP-04 Discovery + modules

Goal: assemble an app.
Deliverables: folder discovery, modules with imports/exports, config namespacing,
collision detection. Depends: WP-03. Acceptance: visibility violation is a boot error.

### WP-05 HTTP foundation

Goal: one dispatch on Bun.
Deliverables: `Bun.serve` kernel, radix + static router, context factory, response
helpers, error boundary. Depends: WP-01, WP-02.
Acceptance: static/dynamic/404/405 correct; context allocation budget met.

### WP-06 Middleware + validation

Goal: compiled chains and schema phases.
Deliverables: middleware runner, scopes/ordering, Standard Schema sections, prepare,
error fields. Depends: WP-05. Acceptance: 3-mw budget; Valibot/Zod parity.

### WP-07 Controllers, contracts, manifest, OpenAPI

Goal: the developer-facing route API.
Deliverables: `defineController`, builder, groups/guards, contracts, route ids,
manifest, reverse routing, OpenAPI generation. Depends: WP-06.
Acceptance: generated spec matches routes; duplicate names rejected.

### WP-08 WebSocket + streaming

Goal: parity across transports.
Deliverables: WS handshake via the same pipeline, per-message validation, SSE,
stream helpers, bounded inbox. Depends: WP-07. Acceptance: HTTP/WS auth parity test.

### WP-09 Data foundation

Goal: typed SQL.
Deliverables: dialect seal, model DSL → IR, query state, Postgres grammar,
executor, hydrator, error mapping, transactions. Depends: WP-01.
Acceptance: PGlite integration suite; no engine types exported.

### WP-10 Relations, migrations, search

Goal: a complete ORM.
Deliverables: all declared relation kinds with consistent scopes, pivot API,
migration ledger + real diff generation, FTS. Depends: WP-09.
Acceptance: eager loads issue no N+1; rollback is all-or-nothing; generated
migration applies twice safely.

### WP-11 Auth + authorization

Goal: identity and one precedence.
Deliverables: Better Auth seal, cookie policy, session middleware, policies/gates,
permission checker seam. Depends: WP-05, WP-09.
Acceptance: HTTP/MCP/panel parity suite; cookie flag test.

### WP-12 Events + jobs

Goal: one background model.
Deliverables: instance-scoped bus, queued listeners via jobs, async queue contract,
worker leases, retries, scheduler, outbox, fakes. Depends: WP-03, WP-05.
Acceptance: durable integration test; afterCommit; no duplicate retry implementation.

### WP-13 Mail, storage, cache drivers

Goal: infrastructure packages.
Deliverables: mail transports via jobs, storage key guards, cache/KV instance scoping
and driver suite. Depends: WP-01. Acceptance: driver contract tests; tenant isolation.

### WP-14 Client + codegen

Goal: end-to-end types.
Deliverables: route-tree generation, typed client proxy, hooks, WS hooks, persistence.
Depends: WP-07. Acceptance: type tests for args/results; no `any` in public types.

### WP-15 UI + panel

Goal: presentation.
Deliverables: one SSR pipeline, navigation, islands, panel manifest/runtime.
Depends: WP-14, WP-13. Acceptance: no source-tree writes at boot; staged headers kept.

### WP-16 CLI + generators

Goal: the developer loop.
Deliverables: `new`, `dev`, `build`, `serve`, `test`, `make:*`, migrate, route:list,
about, doctor. Depends: most. Acceptance: scaffold installs and serves; every factory
has a generator.

### WP-17 Testing harness (continuous)

Goal: confidence.
Deliverables: `createTestApp`, fakes, type tests, gates, coverage. Runs alongside all.

### WP-18 Examples + docs + release

Goal: v1.
Deliverables: four examples (minimal/api/modular/saas), migration guide, API reference,
changesets, release checklist. Depends: WP-17.

## Parallel tracks

- HTTP (05-08) and Data (09-10) are independent after WP-01/02.
- Auth (11), Events/Jobs (12), Mail/Storage/Cache (13) can run in parallel.
- Client/UI (14-15) start after the route manifest is stable.
- Testing (17) is continuous, not a phase.

## Rules

- Every package lands green: typecheck, tests, gates.
- A package is not "done" with unimplemented exports; remove or defer.
- No package depends on a later one in the critical path.
