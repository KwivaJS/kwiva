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
  `AppServer`, pipeline hooks, `channel`, `broadcast`, `presence`, `v`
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
  (engine ADR scheduled), `definePolicy` authorization, `requireAuth`, session
  helpers, client-side `useSession`.
- **Depends on**: `@kwiva/core`, `@kwiva/http`, `@kwiva/data`.
- **Public surface**: `AuthConfig` (the `src/config/auth.ts` section type,
  ADR-0013) + `validateAuthConfig`, provider descriptors (`emailPassword`,
  `magicLink`, `oauth`), session helpers (`createSession`, `getSession`,
  `refreshSession`, `destroySession`, `commitSession`, stores, scrypt
  passwords), `requireAuth`, `sessionController` (`GET /session`),
  `definePolicy` + `can`/`cannot`, `useSession`.

## @kwiva/client — typed client, data hooks

- **Owns**: the config-built `client` singleton (ADR-0013), the typed RPC
  proxy over the app's
  routes, the data hooks (`useResource`, `useList`, `useMutation`,
  `useInfiniteList`, `invalidate`), and WebSocket hooks (`useWsSubscription`,
  `useConnectionState`). Engine seal (ADR-0012): Eden Treaty is the typed
  transport (HTTP + WS) and TanStack Query backs the data-hook cache; both are
  imported only inside this package. The `src/config/client.ts` section type
  (`ClientConfig`) lives here.
- **Depends on**: `@kwiva/core`, `@kwiva/http`, `@kwiva/auth`.
- **Public surface**: `client`, all data hooks, WS hooks, `ClientConfig`.

## @kwiva/ui — pages, rendering

- **Owns**: `definePage`, layout resolution over `src/ui/layouts/` (ADR-0013),
  route matching over the derived registry (ADR-0014), the server rendering
  pipeline, HTML
  shell, hydration, and HMR integration.
- **Depends on**: `@kwiva/core`, `@kwiva/http`, `@kwiva/auth`, `@kwiva/client`.
- **Public surface**: `definePage`, `LayoutProps` (renderer-injected props for
  layout components).

## @kwiva/jobs — queued work

- **Owns**: `defineJob` (Standard Schema input, named queues, tries/backoff/
  jitter/timeout, middleware, `onSuccess`/`onFailure`), `defineTask` (cron +
  `@macros`, manual-only tasks), worker dispatch with retries, chains,
  batches, the failed-job registry, `fakeQueue` test helper, the pure cron
  parser (`parseCron`/`nextRun`/`isDue`), the scheduler
  (`startScheduler`/`tick`/`withoutOverlapping`, dispatching through the
  queue), and `JobsConfig`/`validateJobsConfig` (the `src/config/jobs.ts`
  section type, ADR-0013). Memory engine only (engine ADR scheduled).
  Deferred to M8: `dispatchAfterResponse` (HTTP lifecycle hook),
  crash-recovery redelivery (durable driver), `kwiva task` wiring.
- **Depends on**: `@kwiva/core`, `@kwiva/data`.
- **Public surface**: `defineJob`, `defineTask`, `dispatch`, `dispatchSync`,
  `dispatchChain`, `dispatchBatch`, `startWorker`, `executeWithRetry`,
  `startScheduler`, `tick`, `withoutOverlapping`, `runTask`, `fakeQueue`,
  `failedJobs`, `pruneFailed`, `parseCron`, `nextRun`, `isDue`,
  `validateJobsConfig`, `JobsConfig`, `QueueEngine`, `queue` helpers.

## @kwiva/events — domain events

- **Owns**: `defineEvent`, publish/subscribe, outbox, consumer dispatch
  (broker engine ADR scheduled). M7 delivers in-process: `EventName.emit(data)`
  fans out to handlers registered via `EventName.on(listener, handler)`;
  `broadcast` derives a channel per payload via `channelFor(data)`. `queued` and
  the transactional outbox are accepted options with pass-through behavior.
- **Depends on**: `@kwiva/core`.
- **Public surface**: `defineEvent`, `KwivaEvent` (`emit`/`on`/`channelFor`),
  `EventOptions`, `EventHandler`, `EventsConfig` (the future
  `src/config/events.ts` section type, ADR-0013).

## @kwiva/mail — mailables

- **Owns**: `defineMail`, transports, template rendering. Dispatch is
  `Mail.to(recipient).send(data)` over the `Transport` seam; M7 ships memory
  (assertion-friendly) and console (framework-logger-backed) transports, plus
  string-template rendering (`renderString`, `escapeHtml`). SMTP/SendGrid/Resend
  are documented future transports (interface only, no engines). Templates are
  string-returning functions, not JSX (`react` is sealed to ui/client).
- **Depends on**: `@kwiva/core`.
- **Public surface**: `defineMail`, `Mailable`/`PendingMail`,
  `DefineMailOptions`, `Transport`, `OutgoingMessage`, `MemoryTransport`,
  `ConsoleTransport`, `setTransport`/`getTransport`/`resetTransport`,
  `renderString`, `escapeHtml`, `MailConfig` (the future `src/config/mail.ts`
  section type, ADR-0013).

## @kwiva/cli — commands, generators, toolchain

- **Owns**: the `kwiva` command-line surface: `create`, `make:*` (one per
  factory, ADR-0009), `dev`, `build`, `test`, `migrate`, `seed`, `task`,
  `route:list`, `key:generate`, `defineCommand`. Owns the dev server, build
  orchestration, and test runner directly on the Bun runtime — no toolchain
  engine; nothing toolchain-related is imported by app code. Owns **route-tree
  type codegen** (ADR-0014): `dev`/`build` emit the derived route registry and
  types into `src/.kwiva/types/route-tree.gen.ts`.
- **Depends on**: everything it scripts: core, data, http.
- **Public surface**: the `kwiva` binary, `defineCommand`.

## Graph invariants

- `@kwiva/core` is the root; everything depends on it.
- Packages never depend on `@kwiva/ui` or `@kwiva/cli`.
- The graph gate (`test/functionality/graph.test.ts`) verifies the edges above
  on every CI run.
