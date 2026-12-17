# @kwivajs/data

## 1.0.0

### Major Changes

- 170b6d2: Coordinated 1.0.0 release of the framework packages. The public contract is
  the frozen 23-factory surface, the additive model IR, the DI/API standards in
  ADR-0138/0139, the runnable scaffold and the documented migration path from
  0.x. Optional adapters stay at 0.x until a maturity review.

### Minor Changes

- 7279845: Wave 6 of the architecture redesign: an additive `DurableQueueEngine` contract
  implemented by pg-boss with real lease/retry/fail and awaited persistence;
  federated search moved into `@kwivajs/data` with typed hits, weights and cursor
  pagination; one `PageSnapshot`
  contract, one `composeTree` and shared head semantics across server and client
  rendering; plus workspace-protocol internal dependencies and removal of the
  parked `.moon/` toolchain.
- 66db855: Replace `@kwivajs/auth` internals with Better Auth (ADR-0141) and remove the
  `@kwivajs/auth-better-auth` package. Better Auth and `@better-auth/*` are now
  sealed engines of `@kwivajs/auth`; native session, password, login/register
  controller, token/reset/2FA/magic-link/OAuth code is removed. Kwiva keeps its
  authorization APIs and composes them over BA admin/organization ACL.
  `src/config/auth.ts` is BA-backed and validated by `validateAuthConfig`
  (fail-closed in production). The generic rate limiter moved to `@kwivajs/core`.
  This is a breaking cutover with greenfield data only; see `docs/auth.md` and
  the migration guide. `@kwivajs/data` exposes `getKysely` for the sealed provider.
- aeec933: Remove `registerModel` from the public data surface. Discovered models are bound automatically through `bindName` during discovery, and programmatic models can pass `name` to `defineModel`.
- e54653a: Add the `helpdesk-app` reference example and the additive framework seams it
  needs: `openAPI`, `enforceAutoRestPermissions` and `pageMiddleware` options on
  `bootAppFromRoot`; identity-based deduplication during discovery and a service
  factory filter; `getPglite()` for sharing the embedded database; the
  `createEventBus` barrel export; and pg-boss's native PGLite adapter with an
  async queue disposer.
- 66db855: Migration DSL parity + PostgreSQL capability model. Laravel-shaped column
  conveniences (`foreignIdFor(...).constrained()`, delete actions, `morphs()`,
  `uuidV7()`), model-derived ops (`createTableForModel`, `addColumnForModel`,
  `addColumnsForModel`, `addForeignKeyForModel`, `dropForeignKeyForModel`,
  `addIndexForModel`, `addSearchableForModel`, `dropTableForModel`), explicit
  PostgreSQL rejections (`after()`/`first()`/`unsigned()`), a
  `MigrationCapability` model (`minMajor`, `extensions`, `unsupportedBy`,
  `fallback`) with `probeCapabilities` / `requireCapability` on `server_version`,
  `pg_available_extensions` and driver kind, first-class `MigrationOp`
  (`phase`, `requires`, `up`, `down`) with `afterCommit` post-commit draining,
  and PostgreSQL 18 ops (`defaultUuidV7`, `addVirtualGenerated`,
  `addNotEnforcedCheck`, `withoutOverlapsPrimaryKey`, `notValidForeignKey`,
  `validateConstraint`, `addIndexConcurrently`, `analyze`, `vacuum`,
  `refreshMaterializedViewConcurrently`). New error codes `MIGRATION` +
  `CAPABILITY`. Generated migrations emit model-derived ops (no TODOs); a
  generated migration is immutable once applied.
- 66db855: PostgreSQL 18 advanced migration surface. Added `createExtension`/`dropExtension`,
  `citext()`, `vector(n)`, identity columns, `alterColumn`, `createIndex` with
  gin/brin/gist/hnsw + partial + covering + `CONCURRENTLY`, `createView`/
  `createMaterializedView`/`refreshMaterializedView`/`dropView`, row-level
  security (`enableRowLevelSecurity`, `forceRowLevelSecurity`, `createPolicy`,
  `dropPolicy`, `disableRowLevelSecurity`), native enums (`createEnum`,
  `addEnumValue`, additive-only; `removeEnumValue`/`reorderEnum` rejected),
  `notValid` foreign keys, and `IndexSpec` applied by `createTableForModel`.
  Capability checks now run before emitting SQL: `requireCapability` returns
  `run`/`skip`/`fallback`, queued ops are gated, `fallback` (e.g. plain-index)
  is honoured, and post-commit op failures are named as "migration already
  recorded as applied". `uuidV7()` falls back to `gen_random_uuid()` on PG < 18.
  `DatabaseConfig` gains `enums: "check" | "native"` (default `check`) and
  `extensions` (opt-in PGLite contrib registration: `citext`, `btree_gist`,
  `pg_trgm`). `DatabaseConfig` + `PgliteExtension` + `EnumStorage` +
  `getDatabaseConfig` exported.
- db3c281: v1 Phase 1 — release integrity, app-owned database, graceful shutdown (ADR-0136/0137).

  - `@kwivajs/core`: `AppContext.database?: DatabaseSeam` (structural, no new
    `@kwivajs/*` dependency). `DatabaseSeam` is additive.
  - `@kwivajs/data`: `getKysely()` resolves the app-owned handle from the current
    app-context scope first; `configureDatabase()` becomes a deprecated shim.
  - `@kwivajs/http`: `OpenAPIOptions.enabled` plus `openAPI: false` on `bootApp`;
    `AppServer.shutdown()` drains `waitUntil` work then stops Elysia.
  - `@kwivajs/testing`: `bootAppFromRoot` installs the configured database handle
    and exposes `BootedRoot.shutdown()`; `src/config/openapi.ts` section;
    additive `WithAppContext.http` verb helpers.
  - `@kwivajs/cli`: published `files` now include `src` alongside `bin/kwiva`
    (full packed-install proof and the rest of the package graph are in
    `v1-packaging.md`).
  - `@kwivajs/ui`: removed an unused `RouteTree` import.
  - Repo gates: `bun run ci` now runs lint and example typecheck/test; ratchet
    baselines no longer self-heal (`KWIVA_UPDATE_BASELINES=1` to create);
    browser-reachable core-root imports are gated.
  - Elysia stays at `2.0.0-beta.30` with a signed risk acceptance (ADR-0136):
    no stable Elysia 2 exists and `2.0.0-rc.6` broke WebSocket tests.

### Patch Changes

- The migration column DSL gains `defaultRaw(expression)` for database-generated
  defaults such as `gen_random_uuid()`.
- 6badfb6: Move framework runtime packages to Bun-native filesystem, path, and crypto
  apis. Add shared Bun path/file helpers to `@kwivajs/core`; replace Node builtins
  in runtime code with `Bun.file`, `Bun.write`, `Bun.Glob`, Web Crypto, and
  `Bun.CryptoHasher`. Public behavior and serialized formats are unchanged.
  Documented exceptions remain for `AsyncLocalStorage`, legacy `scrypt$` hashes,
  and a small set of synchronous APIs that Bun cannot serve without changing
  public signatures.
- Update all runtime and toolchain package pins to their latest versions.
  `@elysia/eden` moves to `2.0.0-rc.2` to match the Elysia 2 RC server line;
  the Elysia and OpenAPI RC pins remain ahead of their 1.x `latest` tags.
  Transitive `cross-spawn` and `ws` were explicitly upgraded to clear all
  reported advisories. TypeScript stays on 6.0.3: v7 removes the compiler
  API used by Kwiva's functionality gates.
- db3c281: Publish fix: every package's `files` includes `src` so the `bun` export
  condition resolves from an installed tarball; `packages/cli/bin/kwiva` ships
  with the CLI. `@kwivajs/data` now declares PGLite as a runtime dependency (the
  dialect imports it unconditionally). `bun run verify:pack` packs all workspace
  packages, installs the CLI in a clean project, and runs `kwiva list`/`about`.
- Updated dependencies
- Updated dependencies [6badfb6]
- Updated dependencies [0070b41]
- Updated dependencies [76fa9eb]
- Updated dependencies [911ae72]
- Updated dependencies [7279845]
- Updated dependencies [6badfb6]
- Updated dependencies [66db855]
- Updated dependencies [aeec933]
- Updated dependencies [ca040b2]
- Updated dependencies [e54653a]
- Updated dependencies [66db855]
- Updated dependencies [66db855]
- Updated dependencies [b13a0cb]
- Updated dependencies [6badfb6]
- Updated dependencies [66db855]
- Updated dependencies [e4210f4]
- Updated dependencies [e4210f4]
- Updated dependencies
- Updated dependencies [db3c281]
- Updated dependencies [db3c281]
- Updated dependencies [db3c281]
- Updated dependencies [86c427a]
- Updated dependencies [170b6d2]
- Updated dependencies [4443d2e]
  - @kwivajs/core@1.0.0

## 0.2.0

### Minor Changes

- 511f51f: Add the `@kwivajs/data/testing` subpath exporting `setupTestDb`,
  `teardownTestDb`, `truncateAll`, `registerFixtures`, and `syncSchema` so the
  app test harness can wire the isolated in-memory PGLite lifecycle without
  reaching into private helpers.
- 511f51f: M11 data platform: storage, cache/KV, search and MCP.

  `@kwivajs/core` gains tenant-aware `cache`/`kv` facades over Keyv v6 with tag
  invalidation and single-flight `wrap`, plus additive model-IR search options and
  new `STORAGE_*`/`SEARCH_NOT_CONFIGURED` error codes. `@kwivajs/data` adds
  `db.searchable(...)`, `.search()` with ranked/highlighted results and
  `reindexSearch`. `@kwivajs/storage` is a new package exposing disks over the
  sealed Files SDK (local/memory/s3/gcs/azure/vercel-blob, signed URLs, tenant
  prefixes, fakes). `@kwivajs/search` validates config and federates searches.
  `@kwivajs/mcp` exposes model/controller tools over MCP v2 with policy, tenant and
  audit semantics. `@kwivajs/http` maps the new error codes and `@kwivajs/cli` adds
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
  `RelationDefinition` (additive). `@kwivajs/data` loads them batched — one read
  on the through table and one on the target (never N+1) — and resolves morph
  owners per row. DDL generation emits nullable `{relation}_id` +
  `{relation}_type` columns for `morphTo`, typed as `{relation}Id` /
  `{relation}Type`.
- 511f51f: R2b Wave 2: identity, deferred work, and event plumbing.

  `@kwivajs/auth` adds signed single-use tokens, password reset, email
  verification, magic links, TOTP two-factor with recovery codes, API tokens,
  PKCE OAuth clients, and password confirmation. `@kwivajs/core` adds the
  after-response scope (`afterResponse` / `runWithAfterResponse`) used by
  queued work. `@kwivajs/http` opens that scope around every handler.
  `@kwivajs/jobs` adds payload encryption (AES-256-GCM), `dispatchAfterResponse`,
  and a transactional outbox (`enqueueOutbox` / `drainOutbox`). `@kwivajs/events`
  honors `queued` events/listeners with retries and adds `defineSubscriber`.
  `@kwivajs/data` emits model lifecycle events through `onModelEvent`.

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
  - @kwivajs/core@0.2.0

## 0.1.1

### Patch Changes

- 6404c55: afterCommit flush in transaction().
- 6404c55: Fix PGLite filesystem persistence for nested `dataDir` paths. PGLite's NodeFS creates only the leaf directory, so a configured path like `./var/pgdata` failed on first boot with `ENOENT`. The dialect now creates parent directories (recursively) before opening the database.
- Updated dependencies [1935cf5]
- Updated dependencies [1935cf5]
- Updated dependencies [1935cf5]
  - @kwivajs/core@0.1.1

## 0.1.0

### Minor Changes

- 5c60662: Model DSL with built-in CRUD, auto-exposed REST endpoint specs, migrations with drift detection, seeders, and factories (Eloquent-parity query builder on Kysely/PGLite/Bun.SQL).

### Patch Changes

- Updated dependencies [eb99db8]
  - @kwivajs/core@0.1.0
