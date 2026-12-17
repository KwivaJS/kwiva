# 06 — Package map

Every `@kwivajs/*` package, its public surface, and its dependency edges. The map
must remain acyclic (ADR-0009); new exports land here and in the feature catalog
(`07-feature-catalog.md`) before they are considered public.

## @kwivajs/core — kernel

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
  `@kwivajs/http`), logger (`logger` from the
  wrapper), lifecycle hooks, the cache facade (`Cache`, `initCache`,
  `getCache`, `resetCache`, `CacheSetOptions`, `CacheWrapOptions`, `Lock`,
  `LockHandle`, `LockOptions`, `FencingToken`), the KV
  facade (`Kv`, `KvView`, `initKv`, `getKv`, `resetKv`, `KvSetOptions`, the mount
  API `Kv.mount`/`unmount`/`mounts`/`disconnectMounts` with `KvMountConfig` and
  `KvMountOptions`), store
  contracts (`StoreDriver`, `StoreEntry`, `createStore`, `KeyvStore`,
  `createKeyvDriver`, `CacheConfig`, `KvConfig`, `StoreDriverName`), env-ref
  validation helpers (`checkEnvRefs`, `readEnvRef`, `EnvRefs`) so config files
  name variables instead of holding secrets, the model
  search types (`ModelSearchField`, `ModelSearchOptions`, `SearchWeight`), and
  the shared single-home helpers `escapeHtml`
  (HTML escaping) and the Standard Schema reader (`validateStandard`,
  `issuesToFields`, `StandardSchema`/`StandardIssue`/`StandardResult`).
  Laravel-shaped helpers (ADR-0023) live in `@kwivajs/core/helpers` and
  `@kwivajs/core/collection`: `blank`, `filled`, `value`, `withValue`, `tap`,
  `transform`, `when`, `retry`, `rescue`, `throwIf`, `throwUnless`, `abort*`,
  `env`, `config` (+ `provideConfig`), `auth`, `request`, `now`, `today`,
  `dump`, `dd`, `DumpError`, `info`, `logger`, `dataGet`, `dataSet`, `dataFill`,
  `dataForget`, `dataHas`, `head`, `last`, `collect`, `Collection` and its
  curated Enumerable subset. Ambient state uses ALS only — no globals.
  App feature modules (ADR-0108) add `defineModule`, `isModuleDefinition`,
  `MODULE_ROOT`, `moduleFolder`/`moduleFolderFor`/`moduleKindFolder`/
  `moduleRelativeFolder`, `discoverModules`, `discoverModuleUnits`,
  `discoverAppKind`, `assembleModules`, `joinRoutePath`, `loadAppDefinition`,
  `unitKey`/`scopedName`/`unitSource`, and the `ModuleDefinition`/
  `ModuleScope`/`ModuleRegistry`/`ModuleAssembly`/`ModuleUnitRegistry`/
  `ScopedRegisteredUnit` types, and the resilience helpers
  (`circuitBreaker`, `bulkhead`, `CircuitOpenError`, `BulkheadFullError`,
  `CircuitBreaker`, `Bulkhead` and their options/stats types, ADR-0146).

## @kwivajs/http — HTTP, routing, pipeline, WebSocket

- **Owns**: the Elysia server and route engine (ADR-0011) — route compilation
  from the `api` builder (including WebSocket via `api.ws()` on the controller
  builder, served by Elysia `.ws()`), the request pipeline, session transport,
  and the production/dev server lifecycle. Owns `defineController` (unified
  signature, ADR-0007), `defineMiddleware`, and route contracts (Standard
  Schema, Valibot by default). Engine seal: `elysia` is imported only here.
- **Depends on**: `@kwivajs/core`, `@kwivajs/data`.
- **Public surface**: `defineController`, `defineMiddleware`, `defineRoute`,
  `defineContract` (sectioned request/response schemas; ADR-0015),
  `AppServer`, pipeline hooks, `channel`, `broadcast`, `presence`,
  `broadcastEvent`, `emitAndBroadcast` (domain-event bridge), `v`
  (valibot builders re-exported so app code imports only `@kwivajs/*`), and
  Scalar OpenAPI docs (`mountOpenAPI`, `manifestReferences`, `modelSchemas`);
  `redirect`, `back`, `away` free-function HTTP helpers (ADR-0023), the
  health surface (`defineHealthCheck`, `runHealthChecks`, `databaseCheck`,
  `cacheCheck`, `healthResponse`, `createHealthHandler`,
  `createHealthController`, `validateHealthConfig`), and the opt-in client
  resilience wrappers (`withBreaker`, `withBulkhead`, `withResilience`,
  `RequestResilienceOptions`), and the request-safety middleware
  (`apiVersioning`/`apiVersion`/`versionedGroup`, `signed`/`signedUrl`/
  `hasValidSignature`, `idempotency`, `webhook`/`verifyWebhook`,
  `rawBody`/`rawBodyOf`, `maintenance` and its cache/KV/file stores,
  ADR-0145), the route-rule and HTTP-cache layer (`compileRouteRules`,
  `resolveRouteRules`, `routeRulesFor`, `applyRouteRulePrePass`, `cached`,
  `cachedHandler`, `invalidateRoute`), the server middleware (`secureHeaders`,
  `csp`/`cspNonceFor`, `compress`, `requestId`, `timeout`, `trailingSlash`,
  `ipRestriction`, `serverTiming`/`timingFor`, `earlyHints`, `basicAuth`,
  `jsonRpc`, `setChunkedCookie`/`getChunkedCookie`/`deleteChunkedCookie`,
  `requestFingerprint`), static asset serving (`serveAsset`), proxy helpers
  (`proxy`, `proxyRequest`, `getProxyRequestHeaders`) and multipart file
  schemas (`file`, `files`, `formFile`, `formFiles`).

## @kwivajs/data — persistence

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
  only SQL-writing package — not a new engine import. Also owns per-model REST
  query allowlists (ADR-0072): the `rest` model option (`allowedFilters`,
  `allowedSorts`, `allowedIncludes`, `allowedFields`, `maxPerPage`) enforced by
  the auto-REST query parser, which reports unknown or disallowed input as
  `VALIDATION` (422) with per-field issues.
- **Depends on**: `@kwivajs/core`.
- **Public surface**: `defineModel`, `defineMigration`, `defineSeeder`,
  `db` helpers (incl. the `db.searchable(...)` migration op), `DatabaseConfig`,
  `reindexSearch`.

## @kwivajs/auth — identity, sessions, policies

- **Owns**: the Better Auth engine (sealed), its config normalization and
  validation, Elysia mounting, session → `AuthScope` mapping, `requireAuth`,
  `guestOnly`, `definePolicy` authorization (+ `before` hooks, guest-aware
  rules, the policy registry, optional BA mapping), `defineGate` + `authorize`
  / `authorizeGate` / `whereCan` enforcement, the BA admin/organization
  permission bridge, the ambient auth scope (`runWithAuth`, re-entered by the
  pipeline), a KV-backed BA `SecondaryStorage`, and client-side `useSession` /
  `useCan`.
- **Depends on**: `@kwivajs/core`, `@kwivajs/data`, `@kwivajs/http`.
- **Public surface**: `AuthConfig` (the `src/config/auth.ts` section type,
  ADR-0013) + `validateAuthConfig` / `normalizeAuthConfig`, provider
  descriptors (`emailPassword`, `magicLink`, `oauth`), `createAuthRuntime`,
  `requireAuth`, `guestOnly`, `resolveSession`, `resolveAuthScope`,
  `createBetterAuthInstance`, `mountBetterAuth`, `createKvSecondaryStorage`,
  `buildPlugins`, `permissionView`, `checkServerPermission`, `definePolicy` +
  `can`/`cannot` (explicit + ambient), `defineGate` + `checkGate` /
  `authorizeGate`, `authorize`, `whereCan`, the policy registry
  (`registerPolicies`, `policiesFromModules`, `PolicyRegistry`), `useSession`,
  `useCan`, `createKwivaAuthClient` (+ seeding surface). See `docs/auth.md`.

## @kwivajs/client — typed client, data hooks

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
- **Depends on**: `@kwivajs/core`, `@kwivajs/http`.
- **Public surface**: `client`, `initClient`, all data hooks, `useForm`, WS
  hooks, `ClientConfig`, `ClientProvider`, connection manager, and the query
  cache lifecycle (`createQueryClient`, `getQueryClient`, `dehydrateClient`,
  `flushQueryClient`, `clearQueryCache`, `createQueryRendering`,
  `resetQueryClient`). Boot renders pages with an isolated per-document query
  client and embeds the dehydrated cache for hydration.

## @kwivajs/ui — pages, rendering

- **Owns**: `definePage` (load/render/head/middleware, `redirect` /
  `notFound`), layout resolution over `src/ui/layouts/` (ADR-0013),
  route matching over the derived registry (ADR-0014), the server rendering
  pipeline, HTML
  shell, hydration seed, soft navigation (`Link`, `useRouter`, `usePage`,
  `hydrateApp`, ADR-0017), and HMR integration. Bun-native server-only serving
  (`createPagesController`, layout discovery) lives in the
  `@kwivajs/ui/server` subpath so the main barrel stays browser-parseable.
- **Depends on**: `@kwivajs/core`, `@kwivajs/http`.
- **Public surface**: `definePage`, `LayoutProps` (renderer-injected props for
  layout components), navigation (`Link`, `useRouter`, `usePage`,
  `hydrateApp`), renderer (`renderPage`, document shell), registry
  (`pagesFromRegistry`), `server` subpath (pages controller, layouts).

## @kwivajs/jobs — queued work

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
  `src/config/jobs.ts` section type incl. `connections`, ADR-0013). The
  in-process memory driver and the config-selected `"pg-boss"` driver are
  supported; external engines live in sealed provider packages and are never
  app-facing `defineX` factories. Deferred to M8: `dispatchAfterResponse`
  (HTTP lifecycle hook), crash-recovery redelivery for all durable drivers, and
  `kwiva task` wiring.
- **Depends on**: `@kwivajs/core`.
- **Public surface**: `defineJob`, `defineTask`, `dispatch`, `dispatchSync`,
  `dispatchChain`, `dispatchBatch`, `retryFailed`, `retryAllFailed`,
  `startWorker`, `executeWithRetry`, `throttle`, `withoutOverlap`,
  `skipIfBatchCancelled`, `JobReleaseError`, `BatchCancelledError`,
  `onJobEvent`, `queueMetrics`, `startScheduler`, `tick`,
  `withoutOverlapping`, `runTask`, `fakeQueue`, `failedJobs`,
  `pruneFailed`, `parseCron`, `nextRun`, `isDue`, `validateJobsConfig`,
  `JobsConfig`, `ConnectionConfig`, `QueueEngine`, `queue` helpers,
  connection priorities.

## @kwivajs/events — domain events

- **Owns**: `defineEvent`, `defineListener`, `defineSubscriber`, one
  framework-internal bus installed from `src/config/events.ts`, publish/
  subscribe, wildcard patterns, priority ordering, deferred and after-commit
  delivery, injected queue-driver seam, and event fakes (ADR-0132). No public
  event-bus adapter factory; `createEventBus` remains as a deprecated builder.
  Listeners are discovered from `src/app/listeners/` and mounted by the kernel;
  defining a listener is inert. `broadcastOn`/`broadcastAs`/`broadcastWith`/
  `broadcastWhen` stay transport-agnostic and are mapped by `@kwivajs/http`.
- **Depends on**: `@kwivajs/core`.
- **Public surface**: `defineEvent`, `defineListener`, `defineSubscriber`,
  `KwivaEvent` (`emit`/`emitMany`/`emitUntil`/`emitIf`/`emitUnless`/`on`/
  `channelFor`/`hasListeners`/`listenersOf`/`forget`), `KwivaListener`,
  `ListenerContext`, `DefineListenerOptions`, `ListenerQueue`, `EventOptions`,
  `EventHandler`, `EventPayloadSchema`, `BroadcastChannel`, explicit helpers
  (`emit`, `emitIf`, `emitUnless`, `emitUntil`, `listen`, `listenPattern`,
  `eventBus`, `eventList`, `defer`), installation/mount hooks
  (`installEventBus`, `getEventBus`, `disposeEventBus`, `mountEventUnits`),
  injected seams (`setTransactionHook`, `setListenerQueueDriver`), fakes
  (`fakeEvents`, `fakeFor`, `restoreEvents`, `emittedEvents`, `assertEmitted`,
  `assertEmittedTimes`, `assertListening`, `assertNotEmitted`,
  `assertNothingEmitted`, `resetEvents`), `EventsConfig` (the
  `src/config/events.ts` section type, ADR-0013).

## @kwivajs/mail — mailables

- **Owns**: `defineMail`, transports, template rendering. Dispatch is
  `Mail.to(recipient).send(data)` over the `Transport` seam; `queue`/`later`
  record background intent (in-process until M6). The envelope carries
  `from`/`cc`/`bcc`/`replyTo` (named addresses supported), `tags`, and
  `metadata`; content is text (`render`) plus `html`/`text` alternatives and
  `markdown` rendered with string components (`mailButton`, `mailPanel`,
  `mailTable` — no JSX); `Attachment.fromPath`/`fromData` attach files.
  Ships memory (assertion-friendly) and console (framework-logger-backed)
  transports, plus string-template rendering (`renderString`, `escapeHtml`).
  Production transports are config-selected through `mail.transport`; Resend
  lives in a sealed provider package with an internal installer, never in a
  `defineX` factory, and the sealed Nodemailer-backed SMTP transport ships in
  this package. Markdown converts via the sealed `marked` engine.
  `MailConfig.from` is the default sender (via `setMailConfig`).
- **Depends on**: `@kwivajs/core`.
- **Public surface**: `defineMail`, `Mailable`/`PendingMail`
  (`send`/`queue`/`later`), `DefineMailOptions`, `MailField`, `Transport`,
  `OutgoingMessage`, `Address`/`formatAddress`/`formatAddresses`,
  `Attachment`/`MailAttachment`, `MemoryTransport`, `ConsoleTransport`,
  `setTransport`/`getTransport`/`resetTransport`,
  `setMailConfig`/`getMailConfig`/`resetMailConfig`, `renderString`,
  `escapeHtml`, `markdownToHtml`, `renderMarkdown`, `mailButton`, `mailPanel`,
  `MailTransportDefinition`, `registerMailTransport`, `unregisterMailTransport`,
  `resetMailTransports`, `mailTransportNames`, `createTransportFromConfig`,
  `SmtpTransport`, `installSmtpTransport`, `SmtpTransportOptions`, and
  `MailConfig` (the `src/config/mail.ts` section type with `transport` plus env
  references, ADR-0013).

## @kwivajs/notifications — multi-channel notifications

- **Owns**: `defineNotification` (channel declarations plus mail/database/
  broadcast/webhook content builders), the `notify()` delivery path, the
  injectable `NotificationDeliveryContext` (mail transport, database handle or
  writer, broadcaster, webhook sender/secret, jobs dispatcher, delivery
  override), the four channel implementations, the `notifications` table name,
  signed webhook helpers, the queued webhook job, and the `fakeNotifications`
  test surface. The delivery context is installed by the shared boot seam from
  the app's database, jobs dispatcher and `notifications.webhookSecret` (or
  `NOTIFICATION_WEBHOOK_SECRET`); mail resolves from the ambient transport when
  the context does not carry one.
- **Depends on**: `@kwivajs/core`, `@kwivajs/data`, `@kwivajs/events`,
  `@kwivajs/http`, `@kwivajs/jobs`, `@kwivajs/mail`.
- **Public surface**: `defineNotification`, `eraseNotification`,
  `NOTIFICATION_CHANNELS`, `notify`, `setNotificationDeliveryContext` /
  `getNotificationDeliveryContext` / `resetNotificationDeliveryContext`,
  `NotificationDeliveryError`, channel helpers (`deliverMail`,
  `deliverDatabase`, `deliverBroadcast`, `deliverWebhook`, `sendWebhook`,
  `signWebhook`, `DeliverWebhookJob`, `NOTIFICATIONS_TABLE`,
  `WEBHOOK_SIGNATURE_HEADER`), the notification/content/context types, and the
  fakes (`fakeNotifications`, `assertSent`, `assertSentOn`,
  `assertNothingSent`, `restoreNotifications`).

## @kwivajs/i18n — translation catalogs and locale scope

- **Owns**: the `locale` config section type (`LocaleConfig`: `default`,
  `supported`, `fallback`, `catalogs`, `resolve`, `cookie`, `query`) and
  `validateLocaleConfig`; catalog loading/flattening from
  `src/lang/<locale>/<namespace>.ts`; the runtime facade (`initI18n`,
  `getI18n`, `resetI18n`, `setLocale`, `currentLocale`, `runWithLocale`); the
  translation helpers (`translate`/`trans`/`__`, `choice`, `hasTranslation`,
  `translator`) with `:param` interpolation and `Intl.PluralRules`; the
  request resolver (`localeFromRequest`, `parseAcceptLanguage`) and a
  structurally typed `localeMiddleware` that never imports `@kwivajs/http`.
  Native `Intl` is the only engine.
- **Depends on**: nothing (no `@kwivajs/*` dependency).
- **Public surface**: `loadCatalogs`, `flattenCatalog`, `isPluralForms`,
  `DEFAULT_CATALOGS_DIR`, `validateLocaleConfig`, `canonicalLocaleTag`,
  `isValidLocaleTag`, `DEFAULT_RESOLVE_ORDER`, `DEFAULT_COOKIE_NAME`,
  `DEFAULT_QUERY_NAME`, `initI18n`, `getI18n`, `resetI18n`, `setLocale`,
  `currentLocale`, `runWithLocale`, `ambientLocale`, `matchLocale`,
  `supportedLocales`, `localeChain`, `normalizeLocale`, `translate`, `trans`,
  `__`, `choice`, `hasTranslation`, `translator`, `interpolate`,
  `pluralCategory`, `pluralRules`, `selectPlural`, `localeFromRequest`,
  `localeMiddleware`, `parseAcceptLanguage`, and the catalog/config/runtime/
  request types.

## @kwivajs/storage — files and disks (ADR-0018)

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
- **Depends on**: `@kwivajs/core`.
- **Public surface**: `storage`, `Storage`, `initStorage`, `getStorage`,
  `resetStorage`, `Disk`, `assetUrl`, `createServerAssets`, `withServerAssets`,
  `serverAssetDiskName`, `SERVER_ASSET_PREFIX`, `DEFAULT_SERVER_ASSET`,
  `DEFAULT_SERVER_ASSET_ROOT`, `ServerAssetConfig`, `ServerAssetsConfig`,
  `clearAssetManifestCache`,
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

## @kwivajs/image — image processing and conversions (ADR-0143)

- **Owns**: the sharp engine, imported only in
  `src/engine/sharp-adapter.ts`. `image(source)` accepts a path,
  `Uint8Array`/`ArrayBuffer`, or `Blob` (`Bun.file` is a Blob) and chains
  `resize`, `crop`, `cover`, `contain`, `format`, `quality`, `toBuffer`,
  `store(diskOrName, key)`, and `metadata()`. Inputs are capped at 20 MiB and
  40 MP by default (overridable per pipeline) with decompression-bomb guards.
  `defineConversions({ thumb: { width, height, fit, format, quality } })`
  returns an immutable registry with `convert`/`store`; `useConversions`
  activates one for the standalone `convert` and `storeConversion` helpers.
- **Depends on**: `@kwivajs/core`, `@kwivajs/storage`.
- **Public surface**: `image`, `defineConversions`, `convert`,
  `storeConversion`, `useConversions`, `getConversions`,
  `DEFAULT_IMAGE_LIMITS`, `IMAGE_FORMATS`, `IMAGE_POSITIONS`, the facade
  types (`Image`, `ImageSource`, `ImageFormat`, `ImagePosition`,
  `ImageMetadata`, `ImageLimits`, `ImageOptions`, `ResizeOptions`,
  `CropOptions`, `ContainOptions`, `Conversion`, `ConversionFit`,
  `ConversionMap`, `ConversionOptions`, `ConversionStoreOptions`,
  `Conversions`), and `ImageError`/`isImageError`/`imageCodeOf`/
  `ImageErrorCode`.

## @kwivajs/audit — audit trail (ADR-0142)

- **Owns**: the audit event contract (`AuditEvent`, `AuditInput`,
  `AuditSubject`), redaction before hashing/storage, field diffs, SHA-256 hash
  chaining with verification, the tenant-scoped query API (actor/action/
  subject/time, limit + cursor), retention pruning with chain anchors, the
  `audit()` runtime helper, the `audited` model preset over `@kwivajs/data`
  lifecycle events, the `audit` config section, and the single `audit_events`
  table.
- **Depends on**: `@kwivajs/core`, `@kwivajs/data`, `@kwivajs/jobs`.
- **Public surface**: `createAuditLog`, `initAudit`, `audit`, `getAuditLog`,
  `resetAudit`, `pruneAudit`, `auditModel`, `createMemoryAuditStore`,
  `createModelAuditStore`, `installModelAudit`, `auditUnits`, `auditPruneJob`,
  `validateAuditConfig`, `DEFAULT_AUDIT_CONFIG`, `redactValue`, `diffValues`,
  `canonicalize`, `hashEvent`, `verifyAuditChain`, and their types. No `defineX`
  factory: a config section plus runtime helpers (ADR-0139 D1).

## @kwivajs/mcp — agent tools over MCP v2 (ADR-0021)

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
  HTTP handler and stdio transport live under the `@kwivajs/mcp/server` subpath.
- **Depends on**: `@kwivajs/core`, `@kwivajs/http`, `@kwivajs/auth`, `@kwivajs/data`.
- **Public surface**: `defineMcpTool`, `registerMcpTool`, `toolName`,
  `MCP_TOOL_SUFFIX`, `createMcpFetch`, `generateModelTools`,
  `generateControllerTools`, `validateMcpConfig`, `DEFAULT_MCP_CONFIG`,
  `McpConfig`, `ValidatedMcpConfig`, tool contracts (`DefineMcpToolOptions`,
  `McpTool`, `McpToolResult`, `McpToolHandler`, `McpTextContent`, …), and the
  `server` subpath (`createMcpServerHandler`, `runStdio`, `executeToolCall`,
  `toolError`, `toolErrorFromException`, `makeRegistrarFactory`,
  `DEFAULT_RATE_WINDOW`).

## @kwivajs/workflows — durable execution (ADR-0140)

- **Owns**: `defineWorkflow` (durable spec plus start/schedule helpers), the
  explicit runtime (`initWorkflows`/`getWorkflowsRuntime`/`resetWorkflows`),
  workflow registration, worker lifecycle, config section
  (`WorkflowsConfig`), and the in-memory test harness (`withWorkflows`). Engine
  seals: `openworkflow`, its subpaths, and the `postgres` driver are imported
  only inside `src/engine/`. Postgres is the only durable backend; no SQLite
  code or file exists here. The in-memory backend is a test-only fake, never a
  config option.
- **Depends on**: `@kwivajs/core`.
- **Public surface**: `defineWorkflow`, `isWorkflowDefinition`,
  `initWorkflows`, `getWorkflowsRuntime`, `getWorkflowsClient`,
  `registerWorkflows`, `startWorker`, `resetWorkflows`, `sendWorkflowSignal`,
  `cancelWorkflowRun`, `rerunWorkflowRun`, `withWorkflows`, `tickWorkflows`,
  `WorkflowsConfig`, `validateWorkflowsConfig`, `defaultWorkflowsConfig`, and
  the structural step/handle/config types.

## @kwivajs/testing — in-process harness (ADR-0024)

- **Owns**: the shared boot seam `@kwivajs/testing/boot` (`bootAppFromRoot`),
  used by `@kwivajs/cli`'s dev server and by `withApp`; the in-process
  `createTestClient` (configures the `@kwivajs/client` singleton with the
  `instance` transport); and the fresh-PGLite-per-test lifecycle. No engine
  is imported here — data's `./testing` helpers and the fakes from
  `jobs`/`events` are re-exported for ergonomics. No app-facing `defineX`
  factory: these are harness functions, not constructs (ADR-0009).
- **Depends on**: core, data, http, auth, ui, client, jobs, events, mail,
  workflows.
- **Public surface**: `withApp`, `createTestClient`, `bootAppFromRoot`
  (also at `@kwivajs/testing/boot`), the `WithApp*`/`TestClient*` types, and
  the re-exports `defineFactory`, `setupTestDb`/`teardownTestDb`/`truncateAll`,
  `fakeQueue`, and the event fakes.

## @kwivajs/cli — commands, generators, toolchain

- **Owns**: the `kwiva` command-line surface: `create`, `make:*` (one per
  factory, ADR-0009 — including `make:mcp-tool` → `src/app/mcp/tools/`),
  `dev`, `build`, `test`, `migrate`, `seed`, `task`, `route:list`,
  `key:generate`, `defineCommand`, and the M11 commands
  `storage:sync <from> <to> [--prune] [--dry-run]`, `storage:clear [disk] [--force]`,
  `search:reindex [model]`, `mcp`, `mcp:print-config`, and `doctor` (which
  validates storage, search, and MCP config). `config-sections` is a thin
  re-export of the shared `applyConfigSections` seam in
  `@kwivajs/testing/boot`, which initializes `auth`, `mail`, `cache`, `kv`,
  `storage`, `search`, `mcp`, `jobs`, and `events` plain config sections.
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
  ui, jobs, events, mail, storage, mcp, and the shared boot seam in
  `@kwivajs/testing`.
- **Public surface**: the `kwiva` binary; **Kwiva Framework** `CLI_VERSION`
  sourced from `@kwivajs/cli/package.json`, `kwiva version` / `--version` / `-V`
  and `kwiva about`, pure `renderBanner`, styled namespace-grouped command
  listing/help with plain-text defaults; `defineCommand` with
  `parseCommandArgs`/`formatCommandHelp`/`loadAppCommands`/`dispatchAppCommand`
  (`src/app/commands/` discovery); the generator registry (`make:*`,
  `planConstruct`/`writeConstruct`, `MAKE_TARGETS`); the config boot seam
  (`loadAppConfig`/`applyConfigSections`); and the command functions
  `doctorCommand`, `storageSyncCommand`, `storageClearCommand`,
  `searchReindexCommand`, `mcpCommand`, `mcpPrintConfigCommand`, and the
  maintenance commands `down`, `up`, `maintenance:status`
  (`maintenanceCommands`).

## Config-selected provider adapter packages

These packages already exist. They are selected from plain `src/config/*.ts`
sections by driver name; credentials are read from the environment or Cloud
secret store. None exports an app-facing `defineX` factory or `make:` target.

### @kwivajs/jobs-pg-boss

- **Owns**: the pg-boss queue engine behind `@kwivajs/jobs`. Selected with
  `jobs.driver: "pg-boss"` plus env references in `src/config/jobs.ts`.
- **Depends on**: `@kwivajs/jobs`.
- **Public surface**: `installPgBossQueue` and engine option types. No
  `definePgBossQueue`.

### @kwivajs/mail-resend

- **Owns**: the sealed Resend engine and HTTP mail transport. Selected with
  `mail.transport: "resend"` plus env references.
- **Depends on**: `@kwivajs/mail`.
- **Public surface**: `ResendTransport`, `installResendTransport`, and option
  types. No `defineResendTransport` or `defineMailTransport`.

## Proposed M12 product packages

These packages do not exist yet. They follow `docs/features/panel.md` and
`docs/features/ui-kit.md`; the superseded Studio and Admin plans are not
separate packages.

| Package                 | Owns                                                                                                                                  | Depends on                                                      |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| `@kwivajs/ui-kit`       | shadcn-derived Base UI component source, Tailwind tokens, Phosphor registry, motion, tables, views, charts, auth patterns, CSS source | none; React/React DOM are peer dependencies                     |
| `@kwivajs/panel`        | `definePanel*` factories, manifests, generated screens, dashboards, actions, ops screens, audit explorer                              | core, ui, ui-kit, client, auth, http, data, events, jobs, audit |
| `@kwivajs/panel/server` | Panel controller, config validation, runners, adapters, policies, tenant scope, audit explorer over `@kwivajs/audit`                  | core, http, data, auth, events, jobs, storage, mcp, mail, audit |

`@kwivajs/ui-kit` public subpaths: `.`, `/tokens`, `/forms`, `/table`, `/charts`,
`/views`, `/icons`, `/auth`, `/build`, and `styles.css`. It has **no
`@kwivajs/*` dependency**: `@kwivajs/panel`, `@kwivajs/cms`, `@kwivajs/auth` and app code
depend on it; `@kwivajs/ui` does not. Tailwind is compiled by the app's local
`@tailwindcss/cli`, not by the CLI package. UI components are plain React
exports, not `defineX` constructs.

`@kwivajs/panel` public subpaths: `.`, `/manifest`, `/server`, `/ops`, and
`/build`. Default base path is `/panel`; one manifest and one route tree per
panel. Panel is a client of the app's REST surface and does not create a second
CRUD API. `@kwivajs/cms` depends on Panel; Panel never depends on CMS.

## Proposed cloud packages

These packages do not exist yet. They follow `docs/features/cloud.md` and the
three-provider source of truth in `docs/features/cloud-platform-integrations.md`.

| Package               | Owns                                                                                           | Depends on                             |
| --------------------- | ---------------------------------------------------------------------------------------------- | -------------------------------------- |
| `@kwivajs/deploy`     | Provider-neutral deployment records, artifacts, environments, previews, promotion, rollback    | `@kwivajs/core`                        |
| `@kwivajs/cloud`      | Dashboard facade for projects, members, secrets, audit, usage, and capability composition      | core, deploy, neon, cloudflare, vercel |
| `@kwivajs/neon`       | Neon SDKs, Functions bundles, branches, Object Storage, Realtime, and data API                 | core, deploy                           |
| `@kwivajs/cloudflare` | Cloudflare SDKs, Worker bundles, Hyperdrive, R2, Static Assets, Queues, Workflows, edge policy | core, deploy                           |
| `@kwivajs/vercel`     | Vercel Bun Functions, `vercel.json`, Blob, Cron, env references, and origin policy             | core, deploy                           |
| `@kwivajs/ai`         | Cloud-side builder service and LLM seams; no model call in framework runtime or MCP            | core                                   |

`@kwivajs/vercel` owns build, runtime, env, and origin policy; CLI commands under
`@kwivajs/cli` are thin wrappers. Cloudflare owns production edge policy for
every edge-fronted topology, including Vercel compute.

## Graph invariants

- `@kwivajs/core` is the root for framework packages with kernel needs; `@kwivajs/ui-kit` is the sole exception and has zero `@kwivajs/*` dependencies.
- Nothing depends on `@kwivajs/cli`; only `@kwivajs/cli` and `@kwivajs/testing`
  depend on `@kwivajs/ui` (serving pages in dev / booting pages in tests —
  app and other framework packages never do). `@kwivajs/cli` also depends on
  `@kwivajs/testing` for the shared boot seam (ADR-0024).
- `@kwivajs/workflows` depends only on core; `@kwivajs/cli` and `@kwivajs/testing`
  depend on it for the worker command and config validation. It never
  depends on data, http, cli, or testing.
- The M11 packages keep the graph acyclic: `@kwivajs/storage` depends only on
  core; `@kwivajs/mcp` on core, http, auth, and data; search config, `searchAcross`
  and reindex live in `@kwivajs/data` (no `@kwivajs/search` package). `@kwivajs/cli`
  depends on storage, mcp and data in addition to the packages it already
  scripts — it is the entry point, so nothing depends on it. `@kwivajs/core`
  still has zero `@kwivajs/*` deps.
- `@kwivajs/audit` depends only on core, data and jobs; `@kwivajs/image` on core
  and storage. Both keep ownership inward: audit queries through `@kwivajs/data`
  (no second SQL writer), and sharp is sealed inside `@kwivajs/image`.
- Config-selected adapters depend inward only: `auth` depends on
  core/data/http; `jobs-pg-boss` on jobs; and each mail provider on mail. They
  never define public framework constructs.
- M12 keeps the graph acyclic: `@kwivajs/ui-kit` has no `@kwivajs/*` deps;
  `@kwivajs/ui` does not depend on ui-kit. Panel depends on ui-kit and app-facing
  framework packages but never on cli, testing, cloud, provider packages or
  CMS. `@kwivajs/cli` may depend on `panel/manifest`, `panel/build` and
  `panel/server` for commands; `@kwivajs/testing` may depend on `panel/server`
  for the shared boot seam; `@kwivajs/cms` depends on Panel and ui-kit.
  `@kwivajs/panel` and `@kwivajs/testing` also depend on `@kwivajs/audit` for the
  shared audit log (ADR-0142); nothing depends on Panel's deprecated aliases.
- Proposed provider packages also depend only on core and deploy. `@kwivajs/cloud`
  may depend on all provider packages; `@kwivajs/cli` is the only package that may
  depend on the whole graph.
- The graph gate (`test/functionality/graph.test.ts`) verifies the edges above
  on every CI run.
