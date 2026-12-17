# @kwivajs/events

## 1.0.0

### Major Changes

- 170b6d2: Coordinated 1.0.0 release of the framework packages. The public contract is
  the frozen 23-factory surface, the additive model IR, the DI/API standards in
  ADR-0138/0139, the runnable scaffold and the documented migration path from
  0.x. Optional adapters stay at 0.x until a maturity review.

### Minor Changes

- 911ae72: Wave 4 of the architecture redesign: a first-class event bus with middleware
  and pluggable drivers; one client route codec and form writes through the
  mutation invalidation path; MCP tool providers, duplicate-name rejection and a
  mountable controller; storage value objects with opt-in recording, explicit
  tenant scoping and disposal; boot-built `AuthRuntime` and `JobRuntime`;
  `defineCommand` moved into core; and uniform provider installers for Better
  Auth, pg-boss, Resend and SMTP.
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

### Patch Changes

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

- 511f51f: R2a: add the process-wide `EventsConfig` module
  (`setEventsConfig`/`getEventsConfig`/`resetEventsConfig`) plus
  `validateEventsConfig` for `src/config/events.ts` (driver enum + prefix).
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

- 511f51f: R1: split the event definition, dispatch, and subscriber modules into domain
  folders. Public barrel unchanged.
- Updated dependencies [511f51f]
- Updated dependencies [511f51f]
- Updated dependencies [511f51f]
- Updated dependencies [511f51f]
- Updated dependencies [511f51f]
- Updated dependencies [511f51f]
  - @kwivajs/core@0.2.0

## 0.1.0

### Minor Changes

- c1148ef: Laravel-modelled events: defineListener units with auto-subscription, handle/failed/shouldHandle and queue metadata; emitUntil/emitIf/emitUnless dispatch control; Standard Schema payload validation; declarative broadcasting (broadcastOn/broadcastAs/broadcastWith/broadcastWhen) mapped by the @kwivajs/http bridge; fakeEvents testing fakes with assertions.
- 868888c: Initial package implementation.

### Patch Changes

- Updated dependencies [1935cf5]
- Updated dependencies [1935cf5]
- Updated dependencies [1935cf5]
  - @kwivajs/core@0.1.1

## 0.0.1

### Patch Changes

- Updated dependencies [eb99db8]
  - @kwivajs/core@0.1.0
