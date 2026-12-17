# @kwivajs/http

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

### Patch Changes

- 66db855: Add the typed service accessor and ambient app context. `loadService(Factory)`
  and non-throwing `maybeLoadService(Factory)` resolve boot-instantiated services
  by factory identity, inferring the return type from the factory; services are
  bound to their const name by discovery or `createKernel({ services })`.
  `runWithContext()` / `currentContext()` provide a lexical, async-safe app
  context, installed by the HTTP pipeline around middleware, hooks, resolvers and
  handlers. `AppContext`, `RequestContext` and `Kernel` now carry a `ServiceBag`
  generic; `ServicesOf<typeof factories>` infers the whole bag.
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

- Updated dependencies
- Updated dependencies [6badfb6]
- Updated dependencies [0070b41]
- Updated dependencies [76fa9eb]
- Updated dependencies [911ae72]
- Updated dependencies [7279845]
- Updated dependencies [66db855]
- Updated dependencies [6badfb6]
- Updated dependencies [66db855]
- Updated dependencies [aeec933]
- Updated dependencies [ca040b2]
- Updated dependencies [e54653a]
- Updated dependencies [66db855]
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
  - @kwivajs/events@1.0.0
  - @kwivajs/data@1.0.0

## 0.2.0

### Minor Changes

- 511f51f: Add `redirect()`, `back()` and `away()` free-function twins of `ctx.redirect`
  (ADR-0023). The pipeline now re-enters an ambient request scope around both
  the before-handle and handler passes so `request()` and these helpers work in
  hooks, resolvers and handlers.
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

- 511f51f: R2b Wave 1: routing and middleware depth. Routes accept `bind` for route model
  binding (resolved after middleware, before authorization; missing records 404)
  and `name` for URL generation; `api.group()` nests prefixes, names, middleware,
  and bindings. New `routeUrl(manifest, name, params)` reverses a manifest entry.
  Middleware can be referenced by group name (`middlewareGroups` at controller or
  boot scope), and the package ships built-in `cors`, `csrf`, and `rateLimit`
  middleware plus `ctx.header`/`setHeaders`/`json`/`text`/`noContent`/`ip`
  helpers (headers are applied by the pipeline finalizer).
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

- 511f51f: R1: decompose the pipeline lifecycle, controller, contract, websocket, and
  stream modules into domain folders (`pipeline/`, `server/`, `stream/`,
  `controller/`, `websocket/`). Public barrel unchanged.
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
  - @kwivajs/events@0.2.0

## 0.1.0

### Minor Changes

- df47fd6: Add `defineContract`, the typed request/response contract factory (ADR-0015). A contract bundles sectioned request schemas (`body`, `query`, `params`, `headers`, `cookie`) with `authorize`/`prepare` hooks and a response side (`schema`, `status`, `transform`), and types the route handler's `ctx.input` from the declared schemas. Route params also infer from the path template, with an explicit `params` schema winning. The pipeline now validates every declared input section (previously only `body`/`query` ran). Fully backward compatible: raw `input`/`output` routes keep working with untyped `ctx`.
- df47fd6: Event broadcasting bridge: broadcastEvent/emitAndBroadcast map declarative domain-event broadcast config onto WS channels; WS routes hidden from the OpenAPI spec.
- 636e9be: Elysia routes, pipeline, WebSocket, OpenAPI, SSE.
- 939f7da: Scalar OpenAPI docs via the Elysia plugin: valibot route contracts render as request/response schemas (converted by @valibot/to-json-schema), model IR renders as components.schemas, /docs serves a customizable Scalar UI. Routes carry docs-only detail — Kwiva validation stays authoritative. Adds the `v` schema-builder re-export and route `description`.

### Patch Changes

- df47fd6: Re-enter stashed auth scope around downstream pipeline phases; optional ctx.can.
- df47fd6: Close WebSocket sockets on generator return.
- Updated dependencies [1935cf5]
- Updated dependencies [1935cf5]
- Updated dependencies [1935cf5]
- Updated dependencies [6404c55]
- Updated dependencies [6404c55]
- Updated dependencies [c1148ef]
- Updated dependencies [868888c]
  - @kwivajs/core@0.1.1
  - @kwivajs/data@0.1.1
  - @kwivajs/events@0.1.0

## 0.0.1

### Patch Changes

- Updated dependencies [eb99db8]
- Updated dependencies [5c60662]
  - @kwivajs/core@0.1.0
  - @kwivajs/data@0.1.0
