# 06 — Package map

Every `@kwiva/*` package, its public surface, and its dependency edges. The map
must remain acyclic (ADR-0009); new exports land here and in the feature catalog
(`07-feature-catalog.md`) before they are considered public.

## @kwiva/core — kernel

- **Owns**: `defineApp`, `defineConfig`, `loadConfig` (discovery/loading of
  `src/config/*.ts`, env merge/override, section validation, ADR-0013), the
  context object, lifecycle records, typed errors, the logger (evlog,
  ADR-0004), the model IR, and framework utilities. Owns page-route
  **derivation**: the `defineApp` discovery scan derives each discovered
  page's route pattern from its file path (ADR-0014).
- **Depends on**: nothing (self-contained).
- **Public surface**: `defineApp`, `defineConfig`, `loadConfig`,
  `ConfigDefinition`, context types, `KwivaError`, logger (`logger` from the
  wrapper), lifecycle hooks.

## @kwiva/http — HTTP, routing, pipeline, WebSocket

- **Owns**: the Elysia server and route engine (ADR-0011) — route compilation
  from the `api` builder (including WebSocket via `api.ws()` on the controller
  builder, served by Elysia `.ws()`), the request pipeline, session transport,
  and the production/dev server lifecycle. Owns `defineController` (unified
  signature, ADR-0007), `defineMiddleware`, and route contracts (Standard
  Schema, Valibot by default). Engine seal: `elysia` is imported only here.
- **Depends on**: `@kwiva/core`, `@kwiva/data`.
- **Public surface**: `defineController`, `defineMiddleware`, `defineRoute`,
  `AppServer`, pipeline hooks, `channel`, `broadcast`, `presence`,
  `broadcastEvent`, `emitAndBroadcast` (domain-event bridge), `v`
  (valibot builders re-exported so app code imports only `@kwiva/*`), and
  Scalar OpenAPI docs (`mountOpenAPI`, `manifestReferences`, `modelSchemas`).

## @kwiva/data — persistence

- **Owns**: Kysely behind the model DSL (ADR-0010): `defineModel` (with
  fluent typed query builder — camelCase field-ref callbacks and snake_case
  column strings (ADR-0013), + auto-exposed REST endpoints at
  `/api/{pluralized-model-name}`), `defineMigration`, `defineSeeder`. Engine
  seal: `dialect/kysely.ts`, `dialect/pglite.ts`, `dialect/bun-sql.ts` are the
  only files importing Kysely, PGLite, or Bun's `SQL`. The
  `src/config/database.ts` section type (`DatabaseConfig`) lives here.
- **Depends on**: `@kwiva/core`.
- **Public surface**: `defineModel`, `defineMigration`, `defineSeeder`,
  `db` helpers, `DatabaseConfig`.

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
- **Depends on**: `@kwiva/core`, `@kwiva/http`, `@kwiva/data`.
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
- **Depends on**: `@kwiva/core`, `@kwiva/http`, `@kwiva/auth`.
- **Public surface**: `client`, `initClient`, all data hooks, `useForm`, WS
  hooks, `ClientConfig`, `ClientProvider`, connection manager.

## @kwiva/ui — pages, rendering

- **Owns**: `definePage` (load/render/head/middleware, `redirect` /
  `notFound`), layout resolution over `src/ui/layouts/` (ADR-0013),
  route matching over the derived registry (ADR-0014), the server rendering
  pipeline, HTML
  shell, hydration seed, soft navigation (`Link`, `useRouter`, `usePage`,
  `hydrateApp`, ADR-0017), and HMR integration. Node-only serving
  (`createPagesController`, layout discovery) lives in the
  `@kwiva/ui/server` subpath so the main barrel stays browser-parseable.
- **Depends on**: `@kwiva/core`, `@kwiva/http`, `@kwiva/auth`, `@kwiva/client`.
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
- **Depends on**: `@kwiva/core`, `@kwiva/data`.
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

## @kwiva/cli — commands, generators, toolchain

- **Owns**: the `kwiva` command-line surface: `create`, `make:*` (one per
  factory, ADR-0009), `dev`, `build`, `test`, `migrate`, `seed`, `task`,
  `route:list`, `key:generate`, `defineCommand`. Owns the dev server, build
  orchestration, and test runner directly on the Bun runtime — no toolchain
  engine; nothing toolchain-related is imported by app code. Owns **route-tree
  type codegen** (ADR-0014): `dev`/`build` emit the derived route registry and
  types into `src/.kwiva/types/route-tree.gen.ts` (schema introspection:
  valibot default, zod best-effort, `unknown` fallback). Owns the browser
  entry generation + Bun.build pipeline (automatic JSX, workspace-symlink
  resolver) and child-supervised `dev` (respawn on server files, rebuild on
  UI files, SSE full-reload). Remaining commands land in M8.
- **Depends on**: everything it scripts: core, data, http, auth, client,
  ui, jobs.
- **Public surface**: the `kwiva` binary, `defineCommand` (M8).

## Graph invariants

- `@kwiva/core` is the root; everything depends on it.
- Nothing depends on `@kwiva/cli`; only `@kwiva/cli` depends on
  `@kwiva/ui` (it serves pages in dev — app and framework packages never
  do).
- The graph gate (`test/functionality/graph.test.ts`) verifies the edges above
  on every CI run.
