# @kwiva/cli

## 0.3.0

### Minor Changes

- 6f5c6f8: M8: add the remaining framework commands — `create` (app scaffold),
  `migrate`, `migrate:generate`, `migrate:status`, `migrate:down`, `seed`,
  `task`, `route:list`, and `key:generate` — with help coverage and tests.

## 0.2.0

### Minor Changes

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

- 511f51f: R2a: add `defineCommand` (typed options, generated help, `src/app/commands/`
  discovery and dispatch) and one `kwiva make:<construct>` generator per
  factory (18 constructs). Boot now validates and applies the `mail` and
  `events` config sections through a single seam (`loadAppConfig`).

### Patch Changes

- 511f51f: `bootDevServer` now boots through the shared `@kwiva/testing/boot` seam
  (ADR-0024); dev-only concerns (bundle build, dev assets, listen + SSE reload)
  stay in the CLI. Adds a `@kwiva/testing` dependency; dev-server behavior is
  unchanged.
- 511f51f: R1: split the introspection module into `introspect/{standard,valibot,zod}`
  and group the remaining commands into domain folders. Public barrel unchanged.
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
- Updated dependencies [511f51f]
  - @kwiva/data@0.2.0
  - @kwiva/core@0.2.0
  - @kwiva/http@0.2.0
  - @kwiva/storage@0.1.0
  - @kwiva/search@0.1.0
  - @kwiva/mcp@0.1.0
  - @kwiva/auth@0.2.0
  - @kwiva/client@0.2.0
  - @kwiva/events@0.2.0
  - @kwiva/jobs@0.2.0
  - @kwiva/mail@0.2.0
  - @kwiva/ui@0.2.0
  - @kwiva/testing@0.1.0

## 0.1.0

### Minor Changes

- 7560bf3: dev/build/test toolchain with route-tree codegen.

### Patch Changes

- 9c9a4b6: Resolve the client config import in the generated dev/build entry as
  `../config/client` (the entry lives in `src/.kwiva/`), so `src/config/client.ts`
  is actually bundled instead of failing to resolve.
- Updated dependencies [746a1ea]
- Updated dependencies [a76d6ec]
- Updated dependencies [711ad16]
- Updated dependencies [7560bf3]
- Updated dependencies [1935cf5]
- Updated dependencies [1935cf5]
- Updated dependencies [1935cf5]
- Updated dependencies [6404c55]
- Updated dependencies [6404c55]
- Updated dependencies [df47fd6]
- Updated dependencies [df47fd6]
- Updated dependencies [df47fd6]
- Updated dependencies [636e9be]
- Updated dependencies [939f7da]
- Updated dependencies [df47fd6]
- Updated dependencies [41a7bcb]
- Updated dependencies [711ad16]
- Updated dependencies [f6dd386]
- Updated dependencies [7560bf3]
  - @kwiva/auth@0.1.0
  - @kwiva/client@0.1.0
  - @kwiva/core@0.1.1
  - @kwiva/data@0.1.1
  - @kwiva/http@0.1.0
  - @kwiva/jobs@0.1.0
  - @kwiva/ui@0.1.0

## 0.0.1

### Patch Changes

- Updated dependencies [eb99db8]
- Updated dependencies [5c60662]
  - @kwiva/core@0.1.0
  - @kwiva/data@0.1.0
  - @kwiva/http@0.0.1
