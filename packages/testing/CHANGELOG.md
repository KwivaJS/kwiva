# @kwivajs/testing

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
- e54653a: Add the `helpdesk-app` reference example and the additive framework seams it
  needs: `openAPI`, `enforceAutoRestPermissions` and `pageMiddleware` options on
  `bootAppFromRoot`; identity-based deduplication during discovery and a service
  factory filter; `getPglite()` for sharing the embedded database; the
  `createEventBus` barrel export; and pg-boss's native PGLite adapter with an
  async queue disposer.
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

- 6badfb6: Move framework runtime packages to Bun-native filesystem, path, and crypto
  apis. Add shared Bun path/file helpers to `@kwivajs/core`; replace Node builtins
  in runtime code with `Bun.file`, `Bun.write`, `Bun.Glob`, Web Crypto, and
  `Bun.CryptoHasher`. Public behavior and serialized formats are unchanged.
  Documented exceptions remain for `AsyncLocalStorage`, legacy `scrypt$` hashes,
  and a small set of synchronous APIs that Bun cannot serve without changing
  public signatures.
- 66db855: Automatic SSR query-cache hydration. Buffered document renders now create one
  isolated query client per request, discovery-render the page tree so
  `useResource` / `useList` / `useInfiniteList` start their fetches, await them,
  and embed the dehydrated cache in the hydration seed; the browser restores it
  through `ClientProvider` on first render. `@kwivajs/ui` drives the lifecycle
  through the opaque `QueryRendering` seam and injects `queryClient` /
  `queryState` layout props, so TanStack Query stays sealed in `@kwivajs/client`.
  `@kwivajs/client` adds `flushQueryClient`, `clearQueryCache`,
  `createQueryRendering`, `ClientProviderProps`, and `SsrQueryRendering`; the
  shared boot seam configures the typed client in-process for server query
  calls. `kwiva new` generates `src/ui/layouts/root.tsx` with `ClientProvider`.
  Streaming renders and JSON envelopes keep their existing behavior.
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
- Updated dependencies [66db855]
- Updated dependencies [fd38f28]
- Updated dependencies [6badfb6]
- Updated dependencies [66db855]
- Updated dependencies [fd38f28]
- Updated dependencies [e4210f4]
- Updated dependencies [86af377]
- Updated dependencies [aeec933]
- Updated dependencies [ca040b2]
- Updated dependencies [e54653a]
- Updated dependencies [66db855]
- Updated dependencies [e4210f4]
- Updated dependencies [e4210f4]
- Updated dependencies [66db855]
- Updated dependencies [66db855]
- Updated dependencies [b13a0cb]
- Updated dependencies [6badfb6]
- Updated dependencies [66db855]
- Updated dependencies [66db855]
- Updated dependencies [e4210f4]
- Updated dependencies [e4210f4]
- Updated dependencies [e4210f4]
- Updated dependencies [86af377]
- Updated dependencies
- Updated dependencies [db3c281]
- Updated dependencies [db3c281]
- Updated dependencies [db3c281]
- Updated dependencies [86c427a]
- Updated dependencies [170b6d2]
- Updated dependencies [4443d2e]
- Updated dependencies
  - @kwivajs/core@1.0.0
  - @kwivajs/http@1.0.0
  - @kwivajs/auth@1.0.0
  - @kwivajs/client@1.0.0
  - @kwivajs/mail@1.0.0
  - @kwivajs/ui@1.0.0
  - @kwivajs/events@1.0.0
  - @kwivajs/jobs@1.0.0
  - @kwivajs/mcp@1.0.0
  - @kwivajs/storage@1.0.0
  - @kwivajs/data@1.0.0
  - @kwivajs/workflows@1.0.0

## 0.1.0

### Minor Changes

- 511f51f: Introduce `@kwivajs/testing`: `withApp` boots the real app in-process with a
  fresh-PGLite-per-test lifecycle (opt out with `db: false`),
  `createTestClient` configures the one client singleton over an in-process
  transport, and `@kwivajs/testing/boot`'s `bootAppFromRoot` is the shared boot
  seam (ADR-0024). Re-exports data's `defineFactory`/test helpers and the
  jobs/events fakes. No new engine dependencies.

### Patch Changes

- Updated dependencies [511f51f]
- Updated dependencies [511f51f]
- Updated dependencies [511f51f]
- Updated dependencies [511f51f]
- Updated dependencies [511f51f]
- Updated dependencies [511f51f]
- Updated dependencies [511f51f]
- Updated dependencies [511f51f]
- Updated dependencies [511f51f]
- Updated dependencies [511f51f]
- Updated dependencies [511f51f]
- Updated dependencies [511f51f]
- Updated dependencies [511f51f]
- Updated dependencies [511f51f]
- Updated dependencies [511f51f]
- Updated dependencies [511f51f]
- Updated dependencies [511f51f]
- Updated dependencies [511f51f]
- Updated dependencies [511f51f]
- Updated dependencies [511f51f]
- Updated dependencies [511f51f]
- Updated dependencies [511f51f]
- Updated dependencies [511f51f]
  - @kwivajs/data@0.2.0
  - @kwivajs/core@0.2.0
  - @kwivajs/http@0.2.0
  - @kwivajs/auth@0.2.0
  - @kwivajs/client@0.2.0
  - @kwivajs/events@0.2.0
  - @kwivajs/jobs@0.2.0
  - @kwivajs/mail@0.2.0
  - @kwivajs/ui@0.2.0
