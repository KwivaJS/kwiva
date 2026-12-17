# M4 / M5 / M6 upgrade — comprehensive checklist

> **Status: implemented (2026-10-16).** Workstreams A (M5), B (M6), and C
> (M4) are done — code, tests, docs, phase re-opens, and changesets. The
> boxes below are kept as the implementation record; deviations from the
> plan are noted inline (`withoutOverlap` naming, no `engine.release`,
> ADR-0016 transport split, `@kwivajs/ui/server` subpath, core recursive
> page discovery, WS close-on-return fix in `@kwivajs/http`).

Deep improvement of milestones M4 (UI), M5 (Auth), and M6 (Jobs), modeled
after Laravel where necessary. Scope (confirmed): full M4 implementation, M5
core auth flows, M6 Horizon-grade queue parity, with framework docs deepened
to match.

**Execution order: M5 → M6 → M4** (M4 consumes the auth flow surface; M6 is
independent). Every workstream ends with its package gate, the functionality
gates, and a changeset.

## Ground rules

- [x] App code imports only `@kwivajs/*`; no engine leaks past its seal
      (`@elysia/eden`/`@tanstack/*` → `@kwivajs/client`; `react` →
      ui/client/auth; new engines require an ADR first).
- [x] Every new app-facing construct follows the `defineX` + `make:` pairing
      (ADR-0009); const names carry the construct suffix (`PostPolicy`,
      `OnlyEditors` gate, `SendEmailJob`, …).
- [x] `@kwivajs/*` dependency graph stays acyclic — ambient seams (authorization,
      transactions, batch context) live in `@kwivajs/core` via
      `AsyncLocalStorage` (platform builtin, not an engine).
- [x] Framework docs (`docs/framework/*`) are updated in the same change as the
      code they describe.
- [x] Core `Session` and `QueueEngine` changes are additive-only.
- [x] Each workstream ends with `bun run typecheck`, `bun test`,
      `bun test test/functionality/`, and a changeset.

---

## Workstream A — M5 Auth: core Laravel flows

### Batch A1 — Authorization API (close the documented-but-missing gap)

Docs (`11-server.md`, `07-feature-catalog.md`) promise `defineGate`,
`authorize`, `ctx.can`, `whereCan`, `useCan` — none exist in `@kwivajs/auth`.

- [x] Create `packages/auth/src/define-gate.ts`
- [x] `defineGate((user, resource?) => boolean)` — const names end with `Gate`
- [x] Returned gate is frozen; fail-closed on throw/non-true, guest-aware
      (absent users reach the check — no pre-deny)
- [x] Extend `define-policy.ts`:
  - [x] Optional `before: (user, resource) => boolean | null` hook
        (non-null wins; `null` falls through — Laravel model)
  - [x] Absent users reach the rule at runtime (guest-aware rules decide;
        throwing rules fail closed)
  - [x] `can`/`cannot` pass the resolved user through `before` first
- [x] Create `packages/auth/src/policy-registry.ts`
- [x] Policy registry maps resource segment → policy by convention
      (`PostPolicy` → `post` / `posts`)
- [x] `registerPolicies(policies)` consumes `defineApp`'s discovered
      `src/app/policies/` units
- [x] Create ambient auth seam in `packages/core/src/context/auth-als.ts`
- [x] `runWithAuth({ user, policies }, fn)` + `currentAuth()` via
      `AsyncLocalStorage`
- [x] `requireAuth` wraps `next()` in `runWithAuth`
- [x] New exports from `@kwivajs/auth`:
  - [x] `authorize(action, resource?)` — ambient form (throws `FORBIDDEN`);
        explicit form `authorize(policy, user, action, resource?)` also exported
  - [x] `can` / `cannot` ambient + explicit (policy-first) forms
  - [x] `whereCan(action, rows)` — pure per-row filter over the registry
  - [x] `useCan(ability)` — client hook reading abilities embedded in page
        props (`usePage().can`)
- [x] Unit tests: `before` precedence, guest rules, registry resolution,
      ambient scoping, `whereCan`
- [x] Verify engine-seal test passes (no new engines; `node:async_hooks` is a
      platform builtin)

**Docs**

- [x] `11-server.md#policies` — `before` hook, guest-aware rules
- [x] `11-server.md#gates` — `defineGate` final surface
- [x] `11-server.md#checking-abilities` — ambient `authorize`/`ctx.can`/
      `whereCan` semantics
- [x] `07-feature-catalog.md#definegate` — update entry
- [x] `06-package-map.md` — `@kwivajs/auth` public surface

**Commit**

```
feat(auth): implement defineGate and the ambient authorization API
```

### Batch A2 — Login / logout / register flow

- [x] `packages/auth/src/session.ts` additions (additive, non-breaking):
  - [x] `rotateSession(sessionId, options)` — create new id, delete old
        (session-fixation protection; Laravel `Session::regenerate`)
  - [x] `remember` support: `remember: true` flag on the record (additive
        field on core `Session`), long-lived `kwiva_remember` cookie via
        `commitRememberCookie`, `getSession` falls back to it
        (`honorRemember` kill-switch)
  - [x] `attempt({ email, password }, options)` — orchestrates
        `UserStore.findByEmail` + provider `verify` hook (scrypt default),
        rate limiting, rotation, optional remember
  - [x] `login(user, options)` / `logout(sessionId, options)` wrappers
- [x] Create `packages/auth/src/rate-limit.ts`
- [x] In-memory fixed-window limiter (`createRateLimiter` /
      `defaultRateLimiter`): `check(key, { max, windowMs })` →
      `{ ok, remaining, resetAt }`
- [x] Shared by login; exported for general app use
- [x] Create `packages/auth/src/auth-controller.ts`
- [x] `createAuthController()` mounting:
  - [x] `POST /auth/login` — `attempt`, commit session cookie, optional
        remember cookie, rate-limited per IP+email
  - [x] `POST /auth/logout` — destroy session, clear cookies
  - [x] `POST /auth/register` — gated by optional
        `AuthConfig.register.createUser` hook (typed error when unconfigured)
- [x] Responses set cookies via existing `commitSession` / `destroySessionCookie`
      strings (middleware never auto-commits)
- [x] Create `packages/auth/src/guest-only.ts`
- [x] `guestOnly()` middleware — attach identity when present; short-circuit
      when authenticated (redirect for page requests, typed `CONFLICT` error
      for API)
- [x] `auth-config.ts` additive options + `validateAuthConfig` coverage:
  - [x] `register?: { createUser }`
  - [x] `remember?: RememberConfig` (lifetime + cookie overrides)
  - [x] `rateLimit?: { login: { max, windowMs } }`
- [x] Export new surface from `packages/auth/src/index.ts`
- [x] Unit tests: attempt success/failure, rotation deletes old session,
      remember round-trip, rate-limit lockout + window reset, register hook
      missing, guestOnly short-circuit

**Docs**

- [x] `11-server.md#sessions` — rotation, remember-me
- [x] `11-server.md#auth-providers` — attempt orchestration
- [x] New `11-server.md` subsection — login/logout/register endpoints +
      rate limiting + `guestOnly`
- [x] `07-feature-catalog.md` — `attempt` / `login` / `rotateSession` entries
- [x] `06-package-map.md` — auth surface

**Commit**

```
feat(auth): implement login, logout, register flows with rotation and rate limiting
```

### Batch A3 — M5 phase re-open + gate

- [x] `docs/phases/M5-auth.md`: keep 5.1–5.4 checked; append unchecked
      **Batch 5.5** (authorization API) and **Batch 5.6** (login flows)
- [x] Update M5 "What DONE looks like" to include gates, ambient
      `authorize`/`can`, `whereCan`, `useCan`, `attempt`/`login`/`logout`,
      `rotateSession`, `guestOnly`, `authController`, rate limiting,
      remember-me
- [x] Gate:
  - [x] `cd packages/auth && bun run typecheck && bun test`
  - [x] `cd packages/core && bun run typecheck && bun test`
  - [x] `bun test test/functionality/`
- [x] Changeset: `@kwivajs/auth` minor — "Gates, ambient authorization, login
      flows, session rotation, rate limiting."; `@kwivajs/core` patch

---

## Workstream B — M6 Jobs: Horizon-grade parity

### Batch B1 — Job middleware built-ins + release + unique jobs

- [x] Create `packages/jobs/src/middleware.ts` (+ `batch-state.ts` cancel set)
- [x] `throttle(key, { max, windowMs })` — rate-limit middleware; on exceed
      throws `JobReleaseError(delayMs)`
- [x] `withoutOverlap(keyOrFn, { releaseMs })` — expiring lock registry
      (named to avoid colliding with the scheduler's `withoutOverlapping`)
- [x] `skipIfBatchCancelled()` — consults ambient batch id (see B2)
- [x] Release semantics in `define-job.ts` / `worker.ts`:
  - [x] `JobReleaseError` class — signals "re-schedule without consuming a
        try" (Laravel `release`)
  - [ ] ~~`QueueEngine` gains additive `release(id, delayMs)`~~ — skipped:
        in-process retry subsumes it (sleeps + same-attempt rerun, bounded
        by `tries`); durable drivers add lease ops later
  - [x] `executeWithRetry` handles release before retry accounting
- [x] Unique jobs:
  - [x] `defineJob({ unique: { key: (input) => string, ttlMs? } })`
  - [x] Engine-agnostic tracker (`unique.ts`: claim/settle/release) with
        liveness via additive `QueueEngine.has(id)`; records carry `uniqueKey`
  - [x] Duplicate `dispatch` returns the existing pending id (no double-run)
- [x] Ambient batch context in `packages/core` (`runWithBatch` / `currentBatchId`)
      so middleware can see the executing batch
- [x] Unit tests: throttle window, overlap lock + expiry, release retry
      without try consumption, unique dedupe + release after ack

**Commit**

```
feat(jobs): add built-in job middleware, release semantics, and unique jobs
```

### Batch B2 — Batches upgrade + afterCommit

- [x] Batch registry in `packages/jobs/src/dispatch.ts` (+ new
      `batches.ts`):
  - [x] `dispatchBatch` returns `BatchHandle { id, cancel(), progress() }`
  - [x] `cancelBatch(id)`; cancelled members skipped via
        `skipIfBatchCancelled` / registry check in `executeWithRetry`
  - [x] `progress()` → `{ pending, completed, failed, total }` (+ `skipped`,
        `cancelled`, `id`)
- [x] afterCommit:
  - [x] Core `packages/core/src/context/transaction-als.ts`:
        `runInTransaction(id, fn)` / `onTransactionCommit(cb)` /
        `onTransactionRollback(cb)`
  - [x] `@kwivajs/data` transaction helper enters the scope (single
        integration point)
  - [x] `defineJob({ afterCommit })` + `dispatch(..., { afterCommit })` defer
        `engine.enqueue` to commit; drop on rollback
- [x] Unit tests: handle progress across concurrent members, cancel skips
      remaining, afterCommit enqueues only on commit, rollback drops,
      nested/absent transaction passthrough

**Commit**

```
feat(jobs): add batch handles with cancellation and progress, afterCommit dispatch
```

### Batch B3 — Worker upgrades, failed-retry, lifecycle events, metrics

- [x] Worker options in `worker.ts`:
  - [x] `maxJobs` — stop after N processed
  - [x] Adaptive idle backoff — poll interval grows to `maxPollMs` when
        empty, resets on work
  - [x] `stopWhenEmpty()` on the handle
- [x] Failed-job retry (Laravel `queue:retry`):
  - [x] Extend `FailedJob` with additive `job?: AnyJob` (worker records the
        reference)
  - [x] `retryFailed(id)` — re-enqueue one failed record
  - [x] `retryAllFailed()` — re-enqueue all
- [x] Lifecycle events:
  - [x] `onJobEvent('processing' | 'processed' | 'retrying' | 'failed', h)` +
        `.off` (`job-events.ts`)
  - [x] Fired from the worker (horizon-style observability seam; future
        bridge to `@kwivajs/events`)
- [x] Metrics:
  - [x] `queueMetrics()` → per-queue pending, failed, processed, succeeded,
        inFlight (default engine + worker stats)
- [x] Unit tests: maxJobs stop, idle backoff progression, stopWhenEmpty,
      retryFailed re-enqueue round-trip, event emission order, metrics shape

**Commit**

```
feat(jobs): worker limits, failed-job retry, lifecycle events, and queue metrics
```

### Batch B4 — Scheduler timezone + connection priorities + gate

- [x] Timezone-aware cron in `cron.ts`:
  - [x] `isDue` / `nextRun` accept optional `timeZone` (Intl wall-clock)
  - [x] `startScheduler` reads `JobsConfig.scheduler.timezone`; local-time
        default preserved
- [x] Connections / priorities:
  - [x] `JobsConfig.connections?: Record<string, { priority?: number }>`
  - [x] Records carry priority; `due()` orders priority-desc then runAt
  - [x] `validateJobsConfig` coverage
- [x] `docs/phases/M6-jobs.md` re-open: keep 6.1–6.3 checked; append
      unchecked **Batches 6.4–6.7** (middleware/unique, batches/afterCommit,
      worker/observability, scheduler/priorities); update DONE list
- [x] Docs:
  - [x] `07-feature-catalog.md#definejob` — middleware built-ins, unique,
        afterCommit, release, events, metrics
- [x] `07-feature-catalog.md#deftask` — timezone
  - [x] `06-package-map.md` — jobs surface
- [x] Gate:
  - [x] `cd packages/jobs && bun run typecheck && bun test`
  - [x] `cd packages/data && bun run typecheck && bun test`
  - [x] `bun test test/functionality/`
- [x] Changeset: `@kwivajs/jobs` minor — "Job middleware, unique jobs,
      batches with cancellation, afterCommit, worker limits, failed retry,
      lifecycle events, metrics, timezone-aware scheduling.";
      `@kwivajs/core` patch; `@kwivajs/data` patch

---

## Workstream C — M4 UI: full implementation

### Batch C1 — 4.1 CLI dev/build/test toolchain (`packages/cli`)

Vite is withdrawn (ADR-0005) — Bun-native, modeled on Laravel's refresh loop.

- [x] `kwiva dev`:
  - [x] Boot the app server (child supervision: `.kwiva/serve.gen.ts` →
        `bootDevServer`, respawn on server-file changes)
  - [x] Client asset pipeline via `Bun.build` (dist output file, rebuilt by a
        watcher over `src/ui/**` + `src/config/client.ts`)
  - [x] Inject a reload client that subscribes to `GET /__kwiva/reload` (SSE,
        generation counter) and does a **full page reload** on change
  - [x] Server-file changes (`bootstrap/`, controllers, services) restart the
        runtime through the CLI while the browser tab survives
- [x] `kwiva build`:
  - [x] Route-tree codegen + `Bun.build` client bundle → `dist/client/`
  - [x] Browser entry emission (`.kwiva/entry.client.tsx`: config + route
        map → `initClient`, pages + layouts → `hydrateApp`)
- [x] `kwiva test` — spawn `bun test` with app tsconfig paths
- [x] Route-tree codegen (ADR-0014):
  - [x] Scan `src/ui/pages`, emit `src/.kwiva/types/route-tree.gen.ts`
        (registry: pattern, params type, module refs + introspected
        input/output types; no Elysia-type export — ADR-0016)
  - [x] Regenerate on page add/rename/remove
- [x] `docs/framework/12-ui.md#dev-experience-with-hmr` — rewrite to
      full-reload semantics (Laravel parity); Fast Refresh noted as future
- [x] `06-package-map.md` — `@kwivajs/cli` gains deps on auth/client/ui
      ("depends on everything it scripts"); graph invariant updated
      (only cli may depend on ui)
- [x] Unit/integration tests: codegen snapshot, watcher invalidation,
      build output layout

**Commit**

```
feat(cli): implement dev/build/test toolchain with route-tree codegen
```

### Batch C2 — 4.2 definePage + layout resolution (`packages/ui`)

- [x] Create `packages/ui/src/define-page.ts`
- [x] Two forms per ADR-0014:
  - [x] Discovered: `definePage({ load, render })` — route derived
  - [x] Additive: `definePage(path, { load, render })` — explicit wins
- [x] `PageLoadContext` extends pipeline ctx (params, user/session when middleware
      ran, `redirect`/`notFound` control flow from `load`)
- [x] `load` result generic flows into `render` props
- [x] Create `packages/ui/src/layout-resolution.ts`
- [x] Resolve `src/ui/layouts/` by derived path (ADR-0013/0014):
  - [x] `root.tsx` wraps every page
  - [x] Path-mirrored file scopes its subtree; deepest match wraps first,
        ancestors compose outward
  - [x] `LayoutProps { children, session, ...ctx }`
- [x] Pipeline integration:
  - [x] Page routes compile into the Elysia app (wired from CLI/bootstrap —
        nothing in `packages/*` depends on `@kwivajs/ui`)
  - [x] Middleware (e.g. `requireAuth`) runs before `load`
  - [x] HTML returned as a Response from the handler
- [x] Unit tests: two-form signatures, layout resolution order, params typing,
      middleware-before-load ordering

**Commit**

```
feat(ui): implement definePage and layout resolution
```

### Batch C3 — 4.3 client singleton + typed proxy (`packages/client`)

- [x] Install `@elysia/eden` (version-locked to the app's Elysia line) and
      `@tanstack/react-query` in `packages/client`
- [x] Create `packages/client/src/client.ts`
- [x] `ClientConfig` (`headers, credentials, fetch, baseUrl, onError,
websocket`) from `src/config/client.ts`
- [x] `initClient(config)` — Eden Treaty runtime under a Kwiva route-id
      proxy (static types from the route tree, not Eden's Elysia-1.x
      inference — ADR-0016)
- [x] Route proxy: `client.PostsController.get({ params })` — typed fetch
- [x] Per-call option overrides
- [x] Error handling: throw on non-success with framework error shape
      (`code`, `message`, `requestId`, `fields`)
- [x] WS transport: `{ url, reconnect: { enabled, delay, maxAttempt }, headers }`
- [x] Export `client`, `ClientConfig`, types from
      `packages/client/src/index.ts`
- [x] Verify engine-seal test passes (`@elysia/eden` only in `@kwivajs/client`)

**Commit**

```
feat(client): implement config-built client singleton with typed proxy
```

### Batch C4 — 4.4 data hooks + WS hooks + Inertia-style helpers

- [x] Data hooks in `packages/client/src/hooks/` (`use-reads.ts`,
      `use-mutation.ts`, `use-infinite-list.ts`, `query-client.ts`):
  - [x] Keys by route id + arguments (`["kwiva", controller, method, args]`
        segments, so family invalidation prefix-matches); SWR semantics;
        `refetch()`; mutation invalidates route family by default, explicit
        list optional
  - [x] Full option passthrough (`staleTime`, `gcTime`, `enabled`, …)
  - [x] SSR hydration support (`ClientProvider`, de/rehydration helpers)
- [x] WS hooks (`connection.ts` manager + `use-ws.ts`):
  - [x] `useWsSubscription(routeId, args?, opts?)` — `{ data, error, status,
send }`, re-subscribe on reconnect, abort teardown; native sockets
        (ADR-0016)
  - [x] `useConnectionState()` — aggregate `'connecting' | 'connected' |
'disconnected'`
- [x] Inertia-style form helper:
  - [x] `use-form.ts` — `useForm(initial)` → `{ data, errors, progress,
processing, submit, transform, reset, clearErrors, setError }`
  - [x] Posts through the typed client; maps framework `err.fields` to
        `errors`
- [x] Export all hooks from `packages/client/src/index.ts`
- [x] Verify engine-seal test passes (`@tanstack/*` only in `@kwivajs/client`)

**Commit**

```
feat(client): implement data hooks, WebSocket hooks, and useForm
```

### Batch C5 — 4.5 typed navigation (new; realizes the ADR-0014 deferral)

- [x] `packages/ui`:
  - [x] `Link` — typed href from the route tree; prefetch-on-hover off by
        default
  - [x] `useRouter()` — `visit`/`reload`/`back`, `preserveState`, progress
        events via `router.on('start'|'finish'|'error')` (the route's method
        wins — pages are GET)
  - [x] `usePage()` — `{ url, component, props, session }`
- [x] All typed against `route-tree.gen.ts` patterns
- [x] New ADR: `docs/framework/adr/ADR-0017-typed-navigation.md` (renumbered — 0015 names `defineContract`)
- [x] Unit tests: visit flows, preserveState, event ordering, usePage shape

**Commit**

```
feat(ui): implement typed navigation with Link, useRouter, and usePage
```

### Batch C6 — 4.6 SSR + hydration + exports

- [x] Create `packages/ui/src/renderer.ts`
- [x] SSR pipeline:
  - [x] Match the page route through the derived registry
  - [x] Run `load` server-side
  - [x] `renderToString` the component tree (layouts composed)
  - [x] Embed hydration seed `{ props, session }` (no dehydrated query
        cache in v1 — hooks refetch on mount; the painted HTML already
        carries the `load` data)
- [x] HTML shell: `<!DOCTYPE html>`, `<head>`, `<body>` structure
- [x] Client bootstrap: `HydrationBoundary` + `QueryClientProvider` resume;
      seed session covers `useSession`/layouts without a round-trip
- [x] Export from `packages/ui/src/index.ts`: `definePage`, `LayoutProps`,
      `Link`, `useRouter`, `usePage` (layouts stay app code)
- [x] Bun-native server-only serving isolated in `@kwivajs/ui/server` subpath (main barrel
      stays browser-parseable)
- [x] Verify engine-seal test passes (renderer sealed behind `@kwivajs/ui`)
- [x] Verify graph gate passes

**Commit**

```
feat(ui): implement SSR, hydration, and finalize all exports
```

### Batch C7 — M4 phase re-open + gate

- [x] `docs/phases/M4-ui.md`: expand 4.1–4.6 checklists with everything above;
      all boxes checked (rewritten post-implementation)
- [x] `docs/framework/12-ui.md`:
  - [x] Rewrite `#dev-experience-with-hmr` (full-reload semantics)
  - [x] New `#navigation` section (Link / useRouter / usePage)
- [x] `docs/framework/09-client.md`:
  - [x] New `#useform` section — form helper + error mapping
  - [x] `#server-rendering` — hydration seed contract
- [x] `docs/framework/07-feature-catalog.md` — definePage entry update,
      client entry update, useForm/Link/useRouter/usePage
- [x] `docs/framework/06-package-map.md` — ui/client/cli surfaces
- [x] `docs/phases/00-master-plan.md` — batch counts for M4/M5/M6
- [x] Gate:
  - [x] `cd packages/ui && bun run typecheck && bun test`
  - [x] `cd packages/client && bun run typecheck && bun test`
  - [x] `cd packages/cli && bun run typecheck && bun test`
  - [x] `bun test test/functionality/`
  - [x] `bun run ci` at the root (full pipeline)
- [x] Changesets: `@kwivajs/ui` minor — "Pages, layout resolution, typed
      navigation, and SSR."; `@kwivajs/client` minor — "Typed client, data
      hooks, WebSocket hooks, useForm."; `@kwivajs/cli` minor — "dev/build/test
      toolchain with route-tree codegen."

---

## Deferred (documented, not in this upgrade)

- [ ] Password reset, email verification, two-factor, OAuth flows → M8
      (existing deferral, unchanged)
- [ ] `onOneServer` scheduler mutex (multi-instance) — noted as future in
      the feature catalog
- [ ] Horizon-style dashboards / supervisor process management — future
      `@kwivajs/panel` territory
- [ ] Partial reloads, deferred props, link prefetching — noted as post-M4
      follow-ups in `12-ui.md`
- [ ] React Fast Refresh (state-preserving HMR) — future, behind the dev
      server seam
