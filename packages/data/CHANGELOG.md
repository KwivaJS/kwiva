# @kwiva/data

## 0.2.0

### Minor Changes

- 511f51f: Add the `@kwiva/data/testing` subpath exporting `setupTestDb`,
  `teardownTestDb`, `truncateAll`, `registerFixtures`, and `syncSchema` so the
  app test harness can wire the isolated in-memory PGLite lifecycle without
  reaching into private helpers.
- 511f51f: M11 data platform: storage, cache/KV, search and MCP.

  `@kwiva/core` gains tenant-aware `cache`/`kv` facades over Keyv v6 with tag
  invalidation and single-flight `wrap`, plus additive model-IR search options and
  new `STORAGE_*`/`SEARCH_NOT_CONFIGURED` error codes. `@kwiva/data` adds
  `db.searchable(...)`, `.search()` with ranked/highlighted results and
  `reindexSearch`. `@kwiva/storage` is a new package exposing disks over the
  sealed Files SDK (local/memory/s3/gcs/azure/vercel-blob, signed URLs, tenant
  prefixes, fakes). `@kwiva/search` validates config and federates searches.
  `@kwiva/mcp` exposes model/controller tools over MCP v2 with policy, tenant and
  audit semantics. `@kwiva/http` maps the new error codes and `@kwiva/cli` adds
  `storage:sync`, `storage:clear`, `search:reindex`, `mcp`, `mcp:print-config`,
  `doctor` and `make:mcp-tool`.

- 511f51f: R2b Wave 1: model attribute pipeline. Models accept `casts` (`json`, `array`,
  `date`, `dateTime`, `bigint`, scalars), `accessors` (enumerable getters, visible
  in `toJSON`), `mutators` (run before write casts), `observe()` bundles of
  lifecycle hooks, and `globalScopes` applied to reads, counts, and writes with a
  `withoutGlobalScopes()` escape hatch. Casts are runtime-only; the model IR
  stays unchanged.
- 511f51f: R2b Wave 1: fluent model surface. Instances gain `refresh`, `replicate`,
  `loadMissing`, `associate`, and `dissociate`; builders gain `firstOrNew` and
  `chunkById` (stable PK paging under concurrent writes). Both are exposed as
  typed model statics and instance methods.
- 511f51f: R2b Wave 1: relation-aware queries. Builders gain `has`, `orHas`, `whereHas`,
  `orWhereHas`, `whereDoesntHave`, `orWhereDoesntHave`, `withCount`, and
  `withAggregate`, compiled as correlated `IN (SELECT …)` / aggregate sub-selects
  (through relations nest a second sub-select). Count/sum/avg results are
  coerced to numbers and exposed on hydrated rows (`commentsCount`, …).
  Unsupported shapes (morphTo existence filters, aggregates over through
  relations) throw rather than emit wrong SQL.
- 511f51f: R2b Wave 1: relations depth. Core gains the `hasOneThrough` / `hasManyThrough`
  and `morphTo` / `morphMany` / `morphToMany` relation kinds plus
  `throughModel` / `morphName` / `firstKey` / `secondKey` on
  `RelationDefinition` (additive). `@kwiva/data` loads them batched — one read
  on the through table and one on the target (never N+1) — and resolves morph
  owners per row. DDL generation emits nullable `{relation}_id` +
  `{relation}_type` columns for `morphTo`, typed as `{relation}Id` /
  `{relation}Type`.
- 511f51f: R2b Wave 2: identity, deferred work, and event plumbing.

  `@kwiva/auth` adds signed single-use tokens, password reset, email
  verification, magic links, TOTP two-factor with recovery codes, API tokens,
  PKCE OAuth clients, and password confirmation. `@kwiva/core` adds the
  after-response scope (`afterResponse` / `runWithAfterResponse`) used by
  queued work. `@kwiva/http` opens that scope around every handler.
  `@kwiva/jobs` adds payload encryption (AES-256-GCM), `dispatchAfterResponse`,
  and a transactional outbox (`enqueueOutbox` / `drainOutbox`). `@kwiva/events`
  honors `queued` events/listeners with retries and adds `defineSubscriber`.
  `@kwiva/data` emits model lifecycle events through `onModelEvent`.

### Patch Changes

- 511f51f: R1: split the query builder, model IR, instance, migrations, and relations
  modules into domain folders (`query/{clauses,actions,grammars,processors}`,
  `model/{concerns,instance}`, `migrations/{ddl,runner,introspect,generate,render}`,
  `runtime/`). Removes the unused `ulid` dependency. Public barrel unchanged.
- Updated dependencies [511f51f]
- Updated dependencies [511f51f]
- Updated dependencies [511f51f]
- Updated dependencies [511f51f]
- Updated dependencies [511f51f]
- Updated dependencies [511f51f]
  - @kwiva/core@0.2.0

## 0.1.1

### Patch Changes

- 6404c55: afterCommit flush in transaction().
- 6404c55: Fix PGLite filesystem persistence for nested `dataDir` paths. PGLite's NodeFS creates only the leaf directory, so a configured path like `./var/pgdata` failed on first boot with `ENOENT`. The dialect now creates parent directories (recursively) before opening the database.
- Updated dependencies [1935cf5]
- Updated dependencies [1935cf5]
- Updated dependencies [1935cf5]
  - @kwiva/core@0.1.1

## 0.1.0

### Minor Changes

- 5c60662: Model DSL with built-in CRUD, auto-exposed REST endpoint specs, migrations with drift detection, seeders, and factories (Eloquent-parity query builder on Kysely/PGLite/Bun.SQL).

### Patch Changes

- Updated dependencies [eb99db8]
  - @kwiva/core@0.1.0
