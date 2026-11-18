# @kwiva/http

## 0.2.0

### Minor Changes

- 511f51f: Add `redirect()`, `back()` and `away()` free-function twins of `ctx.redirect`
  (ADR-0023). The pipeline now re-enters an ambient request scope around both
  the before-handle and handler passes so `request()` and these helpers work in
  hooks, resolvers and handlers.
- 511f51f: M11 data platform: storage, cache/KV, search and MCP.

  `@kwiva/core` gains tenant-aware `cache`/`kv` facades over Keyv v6 with tag
  invalidation and single-flight `wrap`, plus additive model-IR search options and
  new `STORAGE_*`/`SEARCH_NOT_CONFIGURED` error codes. `@kwiva/data` adds
  `db.searchable(...)`, `.search()` with ranked/highlighted results and
  `reindexSearch`. `@kwiva/storage` is a new package exposing disks over the
  sealed Files SDK (local/memory/s3/gcs/azure/vercel-blob, signed URLs, tenant
  prefixes, fakes). `@kwiva/search` validates config and federates searches.
  `@kwiva/mcp` exposes model/controller tools over MCP v2 with policy, tenant and
  audit semantics. `@kwiva/http` maps the new error codes and `@kwiva/cli` adds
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

  `@kwiva/auth` adds signed single-use tokens, password reset, email
  verification, magic links, TOTP two-factor with recovery codes, API tokens,
  PKCE OAuth clients, and password confirmation. `@kwiva/core` adds the
  after-response scope (`afterResponse` / `runWithAfterResponse`) used by
  queued work. `@kwiva/http` opens that scope around every handler.
  `@kwiva/jobs` adds payload encryption (AES-256-GCM), `dispatchAfterResponse`,
  and a transactional outbox (`enqueueOutbox` / `drainOutbox`). `@kwiva/events`
  honors `queued` events/listeners with retries and adds `defineSubscriber`.
  `@kwiva/data` emits model lifecycle events through `onModelEvent`.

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
  - @kwiva/data@0.2.0
  - @kwiva/core@0.2.0
  - @kwiva/events@0.2.0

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
  - @kwiva/core@0.1.1
  - @kwiva/data@0.1.1
  - @kwiva/events@0.1.0

## 0.0.1

### Patch Changes

- Updated dependencies [eb99db8]
- Updated dependencies [5c60662]
  - @kwiva/core@0.1.0
  - @kwiva/data@0.1.0
