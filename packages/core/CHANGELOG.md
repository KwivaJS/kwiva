# @kwiva/core

## 0.2.0

### Minor Changes

- 511f51f: Add Laravel-shaped helpers as explicit imports (ADR-0023): predicates and
  control flow (`blank`, `filled`, `value`, `withValue`, `tap`, `transform`,
  `when`, `retry`, `rescue`, `throwIf`, `throwUnless`), ambient `env`/`config`
  (with `provideConfig` ALS scope), `auth`/`request`, `now`/`today`,
  `abort`/`abortIf`/`abortUnless`, logger-backed `dump`/`dd`/`info`, and the
  dot-notation `dataGet`/`dataSet`/`dataFill`/`dataForget`/`dataHas`/`head`/`last`.
  Add `collect()` and a curated, value-oriented `Collection` with the Enumerable
  methods native JS cannot express. New subpaths: `@kwiva/core/helpers` and
  `@kwiva/core/collection`. No globals, no new dependencies.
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

- 511f51f: R2a: `defineApp` gains the additive `commands` array and the opaque
  `CommandDefinition` seam; `discoverKind(root, kind)` exposes single-folder
  discovery so the CLI can load commands without importing the whole app tree.
- 511f51f: R2b Wave 1: relations depth. Core gains the `hasOneThrough` / `hasManyThrough`
  and `morphTo` / `morphMany` / `morphToMany` relation kinds plus
  `throughModel` / `morphName` / `firstKey` / `secondKey` on
  `RelationDefinition` (additive). `@kwiva/data` loads them batched — one read
  on the through table and one on the target (never N+1) — and resolves morph
  owners per row. DDL generation emits nullable `{relation}_id` +
  `{relation}_type` columns for `morphTo`, typed as `{relation}Id` /
  `{relation}Type`.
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
