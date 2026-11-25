# 06 — Package map

Every `@kwiva/*` package, its public surface, and its dependency edges. The map
must remain acyclic (ADR-0009); new exports land here and in the feature catalog
(`07-feature-catalog.md`) before they are considered public.

## @kwiva/core — kernel

- **Owns**: `defineApp`, `defineConfig`, `loadConfig` (discovery/loading of
  `src/config/*.ts`, env merge/override, section validation, ADR-0013), the
  context object (including tenant ALS), lifecycle records, typed errors, the
  logger (evlog, ADR-0004), the cache/KV facades over sealed Keyv v6
  (`src/store/keyv-adapter.ts` is the only file importing `keyv`/`@keyv/*`,
  ADR-0019), the model IR (including the additive `search` block, ADR-0022),
  and framework utilities. Owns page-route
  **derivation**: the `defineApp` discovery scan derives each discovered
  page's route pattern from its file path (ADR-0014).
- **Depends on**: nothing (self-contained).
- **Public surface**: `defineApp`, `defineConfig`, `loadConfig`,
  `ConfigDefinition`, context types, `KwivaError` (error codes now include the
  `STORAGE_*` family and `SEARCH_NOT_CONFIGURED`, mapped to HTTP statuses by
  `@kwiva/http`), logger (`logger` from the
  wrapper), lifecycle hooks, the cache facade (`Cache`, `initCache`,
  `getCache`, `resetCache`, `CacheSetOptions`, `CacheWrapOptions`), the KV
  facade (`Kv`, `KvView`, `initKv`, `getKv`, `resetKv`, `KvSetOptions`), store
  contracts (`StoreDriver`, `StoreEntry`, `createStore`, `KeyvStore`,
  `createKeyvDriver`, `CacheConfig`, `KvConfig`, `StoreDriverName`), the model
  search types (`ModelSearchField`, `ModelSearchOptions`, `SearchWeight`), and
  the shared single-home helpers `escapeHtml`
  (HTML escaping) and the Standard Schema reader (`validateStandard`,
  `issuesToFields`, `StandardSchema`/`StandardIssue`/`StandardResult`).
  Laravel-shaped helpers (ADR-0023) live in `@kwiva/core/helpers` and
  `@kwiva/core/collection`: `blank`, `filled`, `value`, `withValue`, `tap`,
  `transform`, `when`, `retry`, `rescue`, `throwIf`, `throwUnless`, `abort*`,
  `env`, `config` (+ `provideConfig`), `auth`, `request`, `now`, `today`,
  `dump`, `dd`, `DumpError`, `info`, `logger`, `dataGet`, `dataSet`, `dataFill`,
  `dataForget`, `dataHas`, `head`, `last`, `collect`, `Collection` and its
  curated Enumerable subset. Ambient state uses ALS only — no globals.

## @kwiva/http — HTTP, routing, pipeline, WebSocket

- **Owns**: the Elysia server and route engine (ADR-0011) — route compilation
  from the `api` builder (including WebSocket via `api.ws()` on the controller
  builder, served by Elysia `.ws()`), the request pipeline, session transport,
  and the production/dev server lifecycle. Owns `defineController` (unified
  signature, ADR-0007), `defineMiddleware`, and route contracts (Standard
  Schema, Valibot by default). Engine seal: `elysia` is imported only here.
- **Depends on**: `@kwiva/core`, `@kwiva/data`.
- **Public surface**: `defineController`, `defineMiddleware`, `defineRoute`,
  `defineContract` (sectioned request/response schemas; ADR-0015),
  `AppServer`, pipeline hooks, `channel`, `broadcast`, `presence`,
  `broadcastEvent`, `emitAndBroadcast` (domain-event bridge), `v`
  (valibot builders re-exported so app code imports only `@kwiva/*`), and
  Scalar OpenAPI docs (`mountOpenAPI`, `manifestReferences`, `modelSchemas`);
  `redirect`, `back`, `away` free-function HTTP helpers (ADR-0023).

## @kwiva/data — persistence

- **Owns**: Kysely behind the model DSL (ADR-0010): `defineModel` (with
  fluent typed query builder — camelCase field-ref callbacks and snake_case
  column strings (ADR-0013), + auto-exposed REST endpoints at
  `/api/{pluralized-model-name}`), `defineMigration`, `defineSeeder`. Engine
  seal: `dialect/kysely.ts`, `dialect/pglite.ts`, `dialect/bun-sql.ts` are the
  only files importing Kysely, PGLite, or Bun's `SQL`. The
  `src/config/database.ts` section type (`DatabaseConfig`) lives here. Also
  owns Postgres full-text search (ADR-0020): the `search` model option
  (ADR-0022), the `.search(term, options)` builder using
  `websearch_to_tsquery`/`ts_rank`/`ts_headline`, the migration DSL op
  `db.searchable(table, fields, { language? })` (stored generated
  `search_vector` + GIN index), and `reindexSearch`. This is SQL inside the
  only SQL-writing package — not a new engine import.
- **Depends on**: `@kwiva/core`.
- **Public surface**: `defineModel`, `defineMigration`, `defineSeeder`,
  `db` helpers (incl. the `db.searchable(...)` migration op), `DatabaseConfig`,
  `reindexSearch`.

## @kwiva/auth — identity, sessions, policies

- **Owns**: identity, password/session mechanics through the auth core
  (engine ADR scheduled), `definePolicy` authorization (+ `before` hooks,
  guest-aware rules, the policy registry), `defineGate` + `authorize` /
  `authorizeGate` / `whereCan` enforcement, the ambient auth scope
  (`runWithAuth`, re-entered by the pipeline), `requireAuth`, `guestOnly`,
  the login/logout/register flow (`attempt`, `login`, `logout`,
  `rotateSession`, remember-me, fixed-window rate limiting,
  `createAuthController`), session helpers, client-side `useSession` and
  `useCan`.
- **Depends on**: `@kwiva/core`, `@kwiva/http`.
- **Public surface**: `AuthConfig` (the `src/config/auth.ts` section type,
  ADR-0013) + `validateAuthConfig`, provider descriptors (`emailPassword`,
  `magicLink`, `oauth`), session helpers (`createSession`, `getSession`,
  `refreshSession`, `destroySession`, `commitSession`, `rotateSession`,
  remember-me helpers, stores, scrypt passwords), `requireAuth`,
  `guestOnly`, `sessionController` (`GET /session`), `createAuthController`
  (`POST /auth/login`, `POST /auth/logout`, `POST /auth/register`),
  `definePolicy` + `can`/`cannot` (explicit + ambient), `defineGate` +
  `checkGate` / `authorizeGate`, `authorize`, `whereCan`, the policy
  registry (`registerPolicies`, `policiesFromModules`, `PolicyRegistry`),
  `createRateLimiter`, `useSession`, `useCan` (+ seeding surface).

## @kwiva/client — typed client, data hooks

- **Owns**: the config-built `client` singleton (ADR-0013), the typed RPC
  proxy over the app's
  routes, the data hooks (`useResource`, `useList`, `useMutation`,
  `useInfiniteList`, `invalidate`, `useForm`), `ClientProvider` + query
  client management, and WebSocket hooks (`useWsSubscription`,
  `useConnectionState`) over the native-socket connection manager.
  Engine seal (ADR-0012, ADR-0016): Eden Treaty is the HTTP transport and
  TanStack Query backs the data-hook cache; both are
  imported only inside this package. The `src/config/client.ts` section type
  (`ClientConfig`) lives here.
- **Depends on**: `@kwiva/core`, `@kwiva/http`.
- **Public surface**: `client`, `initClient`, all data hooks, `useForm`, WS
  hooks, `ClientConfig`, `ClientProvider`, connection manager.

## @kwiva/ui — pages, rendering

- **Owns**: `definePage` (load/render/head/middleware, `redirect` /
  `notFound`), layout resolution over `src/ui/layouts/` (ADR-0013),
  route matching over the derived registry (ADR-0014), the server rendering
  pipeline, HTML
  shell, hydration seed, soft navigation (`Link`, `useRouter`, `usePage`,
  `hydrateApp`, ADR-0017), and HMR integration. Bun-native server-only serving
  (`createPagesController`, layout discovery) lives in the
  `@kwiva/ui/server` subpath so the main barrel stays browser-parseable.
- **Depends on**: `@kwiva/core`, `@kwiva/http`.
- **Public surface**: `definePage`, `LayoutProps` (renderer-injected props for
  layout components), navigation (`Link`, `useRouter`, `usePage`,
  `hydrateApp`), renderer (`renderPage`, document shell), registry
  (`pagesFromRegistry`), `server` subpath (pages controller, layouts).

## @kwiva/jobs — queued work

- **Owns**: `defineJob` (Standard Schema input, named queues, tries/backoff/
  jitter/timeout, middleware, unique keys, afterCommit, priority,
  `onSuccess`/`onFailure`), built-in job middleware (`throttle`,
  `withoutOverlap`, `skipIfBatchCancelled`, `JobReleaseError`,
  `BatchCancelledError`), the unique-key tracker, `defineTask` (cron +
  `@macros`, manual-only tasks), worker dispatch with retries, release
  handling, chains, batches (handles, cancellation, progress, skips),
  failed-job retry (`retryFailed` / `retryAllFailed`), the failed-job
  registry, lifecycle events (`onJobEvent`), queue metrics
  (`queueMetrics`), `fakeQueue` test helper, the pure cron parser
  (`parseCron`/`nextRun`/`isDue`, timezone-aware), the scheduler
  (`startScheduler`/`tick`/`withoutOverlapping`/`timeZone`, dispatching
  through the queue), and `JobsConfig`/`validateJobsConfig` (the
  `src/config/jobs.ts` section type incl. `connections`, ADR-0013). Memory
  engine only (engine ADR scheduled). Deferred to M8: `dispatchAfterResponse`
  (HTTP lifecycle hook), crash-recovery redelivery (durable driver), `kwiva
task` wiring.
- **Depends on**: `@kwiva/core`.
- **Public surface**: `defineJob`, `defineTask`, `dispatch`, `dispatchSync`,
  `dispatchChain`, `dispatchBatch`, `retryFailed`, `retryAllFailed`,
  `startWorker`, `executeWithRetry`, `throttle`, `withoutOverlap`,
  `skipIfBatchCancelled`, `JobReleaseError`, `BatchCancelledError`,
  `onJobEvent`, `queueMetrics`, `startScheduler`, `tick`,
  `withoutOverlapping`, `runTask`, `fakeQueue`, `failedJobs`,
  `pruneFailed`, `parseCron`, `nextRun`, `isDue`, `validateJobsConfig`,
  `JobsConfig`, `ConnectionConfig`, `QueueEngine`, `queue` helpers,
  connection priorities.

## @kwiva/events — domain events

- **Owns**: `defineEvent`, `defineListener`, publish/subscribe, outbox,
  consumer dispatch (broker engine ADR scheduled). Delivery is in-process:
  `EventName.emit(data)` fans out to handlers registered via
  `EventName.on(listener, handler)`; `emitUntil` resolves the first
  non-undefined response; `emitIf`/`emitUnless` gate on a boolean.
  `defineListener` declares named listener units (`handle`, `failed`,
  `shouldHandle`, queue metadata) with auto-subscription. Optional Standard
  Schema `schema` validates payloads before fan-out. `broadcast` derives a
  channel per payload via `channelFor(data)`; `broadcastOn`/`broadcastAs`/
  `broadcastWith`/`broadcastWhen` declare broadcasting mapped by the
  `@kwiva/http` bridge. `queued` and the transactional outbox are accepted
  options with pass-through behavior. `fakeEvents` + assertions cover tests.
- **Depends on**: `@kwiva/core`.
- **Public surface**: `defineEvent`, `defineListener`, `KwivaEvent`
  (`emit`/`emitUntil`/`emitIf`/`emitUnless`/`on`/`channelFor`),
  `KwivaListener`, `DefineListenerOptions`, `ListenerQueue`, `EventOptions`,
  `EventHandler`, `EventPayloadSchema`, `BroadcastChannel`, `fakeEvents`/
  `restoreEvents`/`emittedEvents`/`assertEmitted`/`assertNotEmitted`/
  `assertNothingEmitted`, `EventsConfig` (the future
  `src/config/events.ts` section type, ADR-0013).

## @kwiva/mail — mailables

- **Owns**: `defineMail`, transports, template rendering. Dispatch is
  `Mail.to(recipient).send(data)` over the `Transport` seam; `queue`/`later`
  record background intent (in-process until M6). The envelope carries
  `from`/`cc`/`bcc`/`replyTo` (named addresses supported), `tags`, and
  `metadata`; content is text (`render`) plus `html`/`text` alternatives and
  `markdown` rendered with string components (`mailButton`, `mailPanel`,
  `mailTable` — no JSX); `Attachment.fromPath`/`fromData` attach files.
  Ships memory (assertion-friendly) and console (framework-logger-backed)
  transports, plus string-template rendering (`renderString`, `escapeHtml`).
  SMTP/SendGrid/Resend are documented future transports (interface only, no
  engines). Markdown converts via the sealed `marked` engine. `MailConfig.from`
  is the default sender (via `setMailConfig`).
- **Depends on**: `@kwiva/core`.
- **Public surface**: `defineMail`, `Mailable`/`PendingMail`
  (`send`/`queue`/`later`), `DefineMailOptions`, `MailField`, `Transport`,
  `OutgoingMessage`, `Address`/`formatAddress`/`formatAddresses`,
  `Attachment`/`MailAttachment`, `MemoryTransport`, `ConsoleTransport`,
  `setTransport`/`getTransport`/`resetTransport`,
  `setMailConfig`/`getMailConfig`/`resetMailConfig`, `renderString`,
  `escapeHtml`, `markdownToHtml`, `renderMarkdown`, `mailButton`, `mailPanel`,
  `mailTable`, `MailConfig` (the future `src/config/mail.ts` section type,
  ADR-0013).

## @kwiva/storage — files and disks (ADR-0018)

- **Owns**: the files-sdk v3 engine, imported only in
  `src/storage/files-adapter.ts` (provider SDKs are optional peers). The
  `src/config/storage.ts` section (`StorageConfig`) declares `default`,
  `disks`, and `tenant.scoped`/`prefix`; a closed driver registry maps
  `local|memory|s3|gcs|azure|vercel-blob` (unknown → `STORAGE_INVALID`). The
  `storage` singleton configures with `initStorage(config)`; `disk(name)`
  exposes `put`, `get`, `download`, `head`, `exists`, `delete`, `list`,
  `listAll`, `search`, `copy`, `move`, `url`, `signedUrl`, `signedUploadUrl`,
  and `file(key)`. Tenant keys are prefixed `{prefix}/{tenantId}/...` and
  fail closed when no tenant is present but the disk is scoped. Errors are
  Kwiva-owned (`StorageError`).
- **Depends on**: `@kwiva/core`.
- **Public surface**: `storage`, `Storage`, `initStorage`, `getStorage`,
  `resetStorage`, `Disk`, `assetUrl`, `clearAssetManifestCache`,
  `validateStorageConfig`, `STORAGE_DRIVERS`, `DEFAULT_LOCAL_ROOT`,
  config types (`StorageConfig`, `DiskConfig`, `ResolvedDiskConfig`,
  `ResolvedStorageConfig`, `StorageDriver`, `StorageTenantConfig`,
  `AssetUrlOptions`), file types (`FileMeta`, `StoredFile`, `UploadResult`,
  `SignedUpload`, `StorageBody`, `KwivaFileHandle`, `ListPage`, `ListParams`,
  `PutOptions`, `SearchParams`, `SignedUploadOptions`, `SignedUrlOptions`,
  `StorageAdapter`, `StorageCall`, `StorageCapabilities`, `StorageUrlOptions`),
  `StorageError`/`isStorageError`/`storageCodeOf`/`StorageErrorCode`, and the
  test fakes `FakeDisk`, `FakeStorage`, `UploadAssertionOptions` with
  `assertUploaded`, `assertExists`, `assertMissing`, `assertDeleted`.

## @kwiva/search — declarative Postgres FTS (ADR-0020)

- **Owns**: config (`src/config/search.ts`, `SearchConfig`), validation,
  federated `searchAcross(models, term, limit?)` merging hits by normalized
  rank, and the reindex entry point. No engine import: Kysely stays in
  `@kwiva/data`, whose `reindexSearch` does the work.
- **Depends on**: `@kwiva/core`, `@kwiva/data`.
- **Public surface**: `validateSearchConfig`, `searchAcross`, `SearchConfig`,
  `SearchConfigSection`, `SearchHit`.

## @kwiva/mcp — agent tools over MCP v2 (ADR-0021)

- **Owns**: the MCP v2 engine, imported only in `src/mcp/mcp-adapter.ts`.
  `src/config/mcp.ts` declares `McpConfig` (`enabled`, `route`,
  `transport: streamable|stdio`, `auth: session|bearer|none`, `models`,
  `controllers`, `readOnly`, `scopes`). Opted-in models yield
  `{model}_list/_get/_create/_update/_delete` (`readOnly` keeps only
  `list`/`get`); controllers yield `{controller}_{action}`. Custom tools use
  `defineMcpTool` (const suffix `Tool`) discovered from `src/app/mcp/tools/`
  plus explicit `tools: [...]`. Every call re-enters the ambient auth and
  tenant scope, checks the `{resource}.{action}` ability, returns `isError`
  tool results rather than 500s, and emits an audit event (metadata only).
  HTTP handler and stdio transport live under the `@kwiva/mcp/server` subpath.
- **Depends on**: `@kwiva/core`, `@kwiva/http`, `@kwiva/auth`, `@kwiva/data`.
- **Public surface**: `defineMcpTool`, `registerMcpTool`, `toolName`,
  `MCP_TOOL_SUFFIX`, `createMcpFetch`, `generateModelTools`,
  `generateControllerTools`, `validateMcpConfig`, `DEFAULT_MCP_CONFIG`,
  `McpConfig`, `ValidatedMcpConfig`, tool contracts (`DefineMcpToolOptions`,
  `McpTool`, `McpToolResult`, `McpToolHandler`, `McpTextContent`, …), and the
  `server` subpath (`createMcpServerHandler`, `runStdio`, `executeToolCall`,
  `toolError`, `toolErrorFromException`, `makeRegistrarFactory`,
  `DEFAULT_RATE_WINDOW`).

## @kwiva/testing — in-process harness (ADR-0024)

- **Owns**: the shared boot seam `@kwiva/testing/boot` (`bootAppFromRoot`),
  used by `@kwiva/cli`'s dev server and by `withApp`; the in-process
  `createTestClient` (configures the `@kwiva/client` singleton with the
  `instance` transport); and the fresh-PGLite-per-test lifecycle. No engine
  is imported here — data's `./testing` helpers and the fakes from
  `jobs`/`events` are re-exported for ergonomics. No app-facing `defineX`
  factory: these are harness functions, not constructs (ADR-0009).
- **Depends on**: core, data, http, auth, ui, client, jobs, events, mail.
- **Public surface**: `withApp`, `createTestClient`, `bootAppFromRoot`
  (also at `@kwiva/testing/boot`), the `WithApp*`/`TestClient*` types, and
  the re-exports `defineFactory`, `setupTestDb`/`teardownTestDb`/`truncateAll`,
  `fakeQueue`, and the event fakes.

## @kwiva/cli — commands, generators, toolchain

- **Owns**: the `kwiva` command-line surface: `create`, `make:*` (one per
  factory, ADR-0009 — including `make:mcp-tool` → `src/app/mcp/tools/`),
  `dev`, `build`, `test`, `migrate`, `seed`, `task`, `route:list`,
  `key:generate`, `defineCommand`, and the M11 commands
  `storage:sync <from> <to> [--prune] [--dry-run]`, `storage:clear [disk] [--force]`,
  `search:reindex [model]`, `mcp`, `mcp:print-config`, and `doctor` (which
  validates storage, search, and MCP config). `config-sections` validates and
  initializes the `cache`, `kv`, `storage`, `search`, and `mcp` sections.
  Owns the dev server, build
  orchestration, and test runner directly on the Bun runtime — no toolchain
  engine; nothing toolchain-related is imported by app code. Owns **route-tree
  type codegen** (ADR-0014): `dev`/`build` emit the derived route registry and
  types into `src/.kwiva/types/route-tree.gen.ts` (schema introspection:
  valibot default, zod best-effort, `unknown` fallback). Owns the browser
  entry generation + Bun.build pipeline (automatic JSX, workspace-symlink
  resolver) and child-supervised `dev` (respawn on server files, rebuild on
  UI files, SSE full-reload). Remaining commands land in M8.
- **Depends on**: everything it scripts: core, data, http, auth, client,
  ui, jobs, events, mail, storage, search, mcp, and the shared boot seam in
  `@kwiva/testing`.
- **Public surface**: the `kwiva` binary; `defineCommand` with
  `parseCommandArgs`/`formatCommandHelp`/`loadAppCommands`/`dispatchAppCommand`
  (`src/app/commands/` discovery); the generator registry (`make:*`,
  `planConstruct`/`writeConstruct`, `MAKE_TARGETS`); the config boot seam
  (`loadAppConfig`/`applyConfigSections`); and the command functions
  `doctorCommand`, `storageSyncCommand`, `storageClearCommand`,
  `searchReindexCommand`, `mcpCommand`, `mcpPrintConfigCommand`.

## Graph invariants

- `@kwiva/core` is the root; everything depends on it.
- Nothing depends on `@kwiva/cli`; only `@kwiva/cli` and `@kwiva/testing`
  depend on `@kwiva/ui` (serving pages in dev / booting pages in tests —
  app and other framework packages never do). `@kwiva/cli` also depends on
  `@kwiva/testing` for the shared boot seam (ADR-0024).
- The M11 packages keep the graph acyclic: `@kwiva/storage` depends only on
  core; `@kwiva/search` on core + data; `@kwiva/mcp` on core, http, auth,
  and data. `@kwiva/cli` depends on all three (`storage`, `search`, `mcp`)
  in addition to the packages it already scripts — it is the entry point,
  so nothing depends on it. `@kwiva/core` still has zero `@kwiva/*` deps.
- The graph gate (`test/functionality/graph.test.ts`) verifies the edges above
  on every CI run.
