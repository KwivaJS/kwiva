# @kwivajs/core

## 1.0.0

### Major Changes

- 170b6d2: Coordinated 1.0.0 release of the framework packages. The public contract is
  the frozen 23-factory surface, the additive model IR, the DI/API standards in
  ADR-0138/0139, the runnable scaffold and the documented migration path from
  0.x. Optional adapters stay at 0.x until a maturity review.

### Minor Changes

- App feature modules (ADR-0108): `defineModule` and `src/modules/<scope>/` discovery in core, scoped identity and module route prefixes, module config and context bags, module-aware boot, `assertUniqueRoutePaths`, and `make:module` / `--module` CLI generators with module-aware loaders.
- 6badfb6: Wave 1 of the architecture redesign: one canonical error contract in core
  (`ERROR_STATUS`, `statusForCode`, `codeForStatus`, `normalizeError`) consumed by
  http and client; one transport-parameterized pipeline path for auto-REST routes
  with an opt-in `permission` ability enforced through an AppContext checker
  (`installPermissionChecker`); declarative route permissions on `RouteOptions`;
  and one shared config-section application path used by both the CLI dev path
  and the test boot seam.
- 0070b41: Wave 2 of the architecture redesign: shared background-work contracts in core
  (`RetryPolicy`, `OutboundMessage`, `retryDelay`), a mail transport registry that
  makes `MailConfig.transport` select providers at boot, config-driven transport
  installation in the shared boot seam, and route-envelope builders extracted so
  the route renderer stays within the size budget.
- 76fa9eb: Wave 3 of the architecture redesign: `createKernel()` in core is the single
  additive composition entry point. It loads config, applies host-injected config
  sections, discovers units, instantiates services, honors the previously inert
  `AppDefinition` state/decorate/resolve/macros fields, and exposes an
  ownership-based `dispose()`. `bootAppFromRoot` now composes through the kernel
  and exposes it on `BootedRoot`, so CLI dev and `withApp` share one composition
  path.
- 911ae72: Wave 4 of the architecture redesign: a first-class event bus with middleware
  and pluggable drivers; one client route codec and form writes through the
  mutation invalidation path; MCP tool providers, duplicate-name rejection and a
  mountable controller; storage value objects with opt-in recording, explicit
  tenant scoping and disposal; boot-built `AuthRuntime` and `JobRuntime`;
  `defineCommand` moved into core; and uniform provider installers for Better
  Auth, pg-boss, Resend and SMTP.
- 6badfb6: Move framework runtime packages to Bun-native filesystem, path, and crypto
  apis. Add shared Bun path/file helpers to `@kwivajs/core`; replace Node builtins
  in runtime code with `Bun.file`, `Bun.write`, `Bun.Glob`, Web Crypto, and
  `Bun.CryptoHasher`. Public behavior and serialized formats are unchanged.
  Documented exceptions remain for `AsyncLocalStorage`, legacy `scrypt$` hashes,
  and a small set of synchronous APIs that Bun cannot serve without changing
  public signatures.
- 66db855: R4 CLI application shell and command contract (ADR-0133–0135).

  - BREAKING: `defineCommand` is a single `{ signature, handle(ctx) }` contract;
    the old `name`/`options`/`handler` record is removed.
  - Removed `optionKind`, `CommandOption`, `CommandOptionKind`,
    `CommandOptionValue`, and `CommandOptions`. Parsed option values are exposed as
    `ParsedOptionValue` / `ParsedOptions`.
  - Artisan-style signatures support `{arg}`, `{arg?}`, `{arg=default}`,
    `{arg*}`, `{arg?*}`, `{--flag}`, `{--opt=}`, `{--opt=default}`, shortcuts,
    arrays, and `: description`. Canonical verbs use `migrate`, `migrate:status`,
    `migrate:rollback`, `db:seed`, `new`, etc.; legacy names are aliases.
  - Central `run(argv)`, registry, namespace grouping, `list`, `help <cmd>`,
    `about`, global flags, lifecycle events, `callCommand(..., { buffer })`,
    `ctx.call`/`ctx.callSilently`, and `ctx.trap` cleanup.
  - First-class make commands (`make:model`, `make:crud`, ...), external stubs
    (`stub:publish`, `stub:list`), `--force`, `--dry-run`, `--check`, `--test`,
    nested names, and companion flags.
  - Terminal I/O layer sealed to `@kwivajs/cli`: `yoctocolors`, `cli-table3`, and
    `@clack/prompts`; `@clack/core` removed; `--json`, `--quiet`, `--no-ansi`,
    TTY/`NO_COLOR`, framed errors, tables, `task`, `twoColumnDetail`, progress.
  - New built-ins: `about`, `env`, `config:show`, `config:cache`, `config:clear`,
    `event:list`, `schedule:*`, `queue:*`, `stub:*`, `route:list` filters,
    `doctor --json`, `key:generate --force`.
  - `writeConstruct` is async; no `Bun.spawnSync` in generators.
  - `queueCommand` is deferred; see ADR-0135.

- ca040b2: Additive env helpers for app-wide configuration: `env()` with no key now
  returns the whole environment record (raw strings), enabling `env().VAR ||
"fixed"` in `src/config/*.ts`; the existing keyed `env("VAR", default)` keeps
  Laravel-style coercion and is unchanged. New `envString("VAR", default)` reads
  a raw string without coercion for string-typed config fields. Both are
  exported from `@kwivajs/core` and `@kwivajs/core/helpers`.

  `applyEnvOverrides` remains in place; config sections may read env directly,
  with SECTION_KEY overrides applied afterward. `EnvRefs` still stores env var
  names only, never literal secrets.

  Runtime correction: a keyed `env("K")` with no default (or an explicit
  `undefined` default) now yields `undefined` when the variable is unset; it
  previously substituted `null`. `env("K", null)` still yields `null`, raw
  `"null"` still coerces to `null`, and coercion of set values is unchanged.

- 66db855: Deep event-handling refactor (ADR-0132): one framework-internal bus installed
  from `src/config/events.ts`; `src/app/listeners/` is a discovered unit kind and
  `defineListener` is inert until the kernel mounts it with an `AppContext`.
  Events gain catalog names, per-event middleware, after-commit delivery,
  priority/`once` subscriptions, `emitMany` and introspection. The bus adds
  wildcard listeners, `defer()`, fakes and an injected transaction/queue seam.
  Explicit helpers (`emit`, `emitIf`, `emitUnless`, `emitUntil`, `listen`,
  `listenPattern`, `eventBus`, `eventList`, `defer`) and stronger fakes
  (`assertEmittedTimes`, `assertListening`, `fakeFor`, `resetEvents`) are exported.
  `make:listener` now writes to `src/app/listeners/`.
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
- b13a0cb: Harden the owned router to enterprise grade without adding an engine.
  Optional route segments (`/posts/:id?`) match zero or one segment anywhere in
  a path and rank between dynamic and splat routes; codegen marks their params
  optional in `RegisteredPages`; `compileHref` drops absent optional segments.
  Route trees now auto-parent each node to its nearest covering layout (an
  explicit `parentId` still wins) and the layout chain for a match follows tree
  ancestors instead of a prefix scan. Route cache keys are canonical (sorted
  search) and can be partitioned by a page's new `loaderDeps` fingerprint, with
  `gcTime` retention honored (default `DEFAULT_GC_TIME`) and dependency-aware
  `invalidateRoute`/`prefetchRoute`/`refreshRoute`. Slow soft visits publish the
  page's `pendingComponent` after `pendingMs` (default 1000ms). `useSearch`
  parses synchronous Standard Schema validators during render through the new
  `tryParseWithSchemaSync` core helper, removing the raw-search first paint.
  Layouts may export `load(ctx)`; the matched chain runs in parallel after
  middleware/search validation, results reach the page through
  `ctx.layoutData` and each layout through the `data` prop, and they travel in
  envelope v2 and the hydration seed (also restored from history snapshots).
- 6badfb6: Rebuild the owned router around one generated, ranked route tree shared by the
  server and browser. `Link` moves from `href` to typed `to`/`params`/`search`;
  add `validateSearch`, `beforeLoad`, route boundaries, envelope v2, abortable and
  deduplicated visits, a URL cache, zero-fetch history restore, prefetch,
  blockers, scroll/focus/announcements, view transitions, and a router event
  timeline. SSR emits the hydration seed in the prologue so streaming hydration
  can start early. No router engine was adopted and page authoring stays a single
  `definePage` in one file.
- 66db855: Add the typed service accessor and ambient app context. `loadService(Factory)`
  and non-throwing `maybeLoadService(Factory)` resolve boot-instantiated services
  by factory identity, inferring the return type from the factory; services are
  bound to their const name by discovery or `createKernel({ services })`.
  `runWithContext()` / `currentContext()` provide a lexical, async-safe app
  context, installed by the HTTP pipeline around middleware, hooks, resolvers and
  handlers. `AppContext`, `RequestContext` and `Kernel` now carry a `ServiceBag`
  generic; `ServicesOf<typeof factories>` infers the whole bag.
- e4210f4: Seal `@standard-schema/utils` in `@kwivajs/core`, re-export `getDotPath` and
  `SchemaError`, and use the official issue-path helper in `issuesToFields`.
  `@kwivajs/mcp` now folds Standard Schema issues through the core seam instead of
  its own path formatter.
- e4210f4: `@kwivajs/core` gains an additive external-driver registry
  (`registerStoreDriver` / `unregisterStoreDriver`) so `createStore({ driver })`
  can resolve a driver supplied by an out-of-tree provider such as
  `redis-direct`. Cache and KV drivers are selected with `cache.driver` or
  `kv.driver` plus an `env.url` key in `src/config/cache.ts` or
  `src/config/kv.ts`; the URL is read from the environment or Cloud secret store,
  never from config literals.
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

- 86c427a: Phase 3 v1 readiness: documented DI contract (boot singletons, named overrides,
  per-request resolvers), generated public API reference, non-empty unit seams,
  `QueryValues` typing and `ctx.html`, a runnable `kwiva new` scaffold with
  `startApp`, global `-h`, real generated-construct smoke tests, and `withApp`
  HTTP helpers with a nested-reuse option.

  `ctx.query` now admits `string | string[]`; strict consumers that assumed a
  single string must narrow. The pinned Elysia beta still collapses repeated keys
  to the last value.

- 4443d2e: Add `@kwivajs/workflows`: durable, resumable workflows backed by OpenWorkflow
  (ADR-0140). `defineWorkflow` ships with `kwiva make:workflow` and discovery
  from `src/app/workflows/`; the runtime initializes explicitly from
  `src/config/workflows.ts` (Postgres only — no SQLite backend), and
  `kwiva workflows:work` runs a Postgres-backed worker with graceful shutdown.
  `@kwivajs/core` learns the `workflows` unit kind and additive app registration;
  `@kwivajs/testing` validates the config section; `@kwivajs/cli` gains the worker
  command and generator. The OpenWorkflow engine and its Postgres driver are
  sealed inside `@kwivajs/workflows`, and the test harness uses an in-memory
  backend fake instead of any SQLite storage.

### Patch Changes

- 7279845: Wave 6 of the architecture redesign: an additive `DurableQueueEngine` contract
  implemented by pg-boss with real lease/retry/fail and awaited persistence;
  federated search moved into `@kwivajs/data` with typed hits, weights and cursor
  pagination; one `PageSnapshot`
  contract, one `composeTree` and shared head semantics across server and client
  rendering; plus workspace-protocol internal dependencies and removal of the
  parked `.moon/` toolchain.
- aeec933: Remove `registerModel` from the public data surface. Discovered models are bound automatically through `bindName` during discovery, and programmatic models can pass `name` to `defineModel`.
- e54653a: Add the `helpdesk-app` reference example and the additive framework seams it
  needs: `openAPI`, `enforceAutoRestPermissions` and `pageMiddleware` options on
  `bootAppFromRoot`; identity-based deduplication during discovery and a service
  factory filter; `getPglite()` for sharing the embedded database; the
  `createEventBus` barrel export; and pg-boss's native PGLite adapter with an
  async queue disposer.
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
- db3c281: v1 Phase 2 — benchmark-gated runtime efficiency (no API change).

  - `@kwivajs/http`: `compilePass()` splits input sections and snapshots
    middleware/hook/resolver/authorize callbacks once per route at boot;
    `validateInput()` accepts the compiled sections through an optional argument.
    Malformed input contracts now fail at boot.
  - `@kwivajs/http`: request headers and cookies are parsed once per `Request` and
    shared with `prepare`/validation; `applyHeaders` mutates mutable responses
    instead of cloning.
  - `@kwivajs/core`: `RequestContext.response` keeps its public type but is now a
    lazy `Response` (no per-request placeholder allocation).
  - Evidence: `engineering/v1-readiness/phase2-results.md` (five-run medians,
    A/B/A drift check, no parity claims).

## 0.2.0

### Minor Changes

- 511f51f: Add Laravel-shaped helpers as explicit imports (ADR-0023): predicates and
  control flow (`blank`, `filled`, `value`, `withValue`, `tap`, `transform`,
  `when`, `retry`, `rescue`, `throwIf`, `throwUnless`), ambient `env`/`config`
  (with `provideConfig` ALS scope), `auth`/`request`, `now`/`today`,
  `abort`/`abortIf`/`abortUnless`, logger-backed `dump`/`dd`/`info`, and the
  dot-notation `dataGet`/`dataSet`/`dataFill`/`dataForget`/`dataHas`/`head`/`last`.
  Add `collect()` and a curated, value-oriented `Collection` with the Enumerable
  methods native JS cannot express. New subpaths: `@kwivajs/core/helpers` and
  `@kwivajs/core/collection`. No globals, no new dependencies.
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

- 511f51f: R2a: `defineApp` gains the additive `commands` array and the opaque
  `CommandDefinition` seam; `discoverKind(root, kind)` exposes single-folder
  discovery so the CLI can load commands without importing the whole app tree.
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

- 511f51f: R1: group the package into domain folders and decompose the oversized
  `define-app`/`config`/model modules. Adds the shared `escapeHtml` and
  Standard-Schema helpers (`validateStandard`, `issuesToFields`). No app-facing
  API break.

## 0.1.1

### Patch Changes

- 1935cf5: Ambient auth scope with pipeline re-entry, session remember flag.
- 1935cf5: Ambient batch and transaction scopes with commit/rollback flush.
- 1935cf5: Recursive page discovery for nested page folders.

## 0.1.0

### Minor Changes

- eb99db8: Core package with defineApp, defineConfig, loadConfig (config discovery, merge, env overrides), context, logger, errors, and the frozen model IR (Eloquent-parity contract).
