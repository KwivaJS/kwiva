# M11 — Data Platform (storage, cache/KV, search, MCP)

**Goal:** Add the file-storage layer (`@kwivajs/storage` over files-sdk), the
cache and KV stores in `@kwivajs/core`, declarative Postgres FTS search
(`@kwivajs/search` + `@kwivajs/data` support), and `@kwivajs/mcp` — exposing opted-in
models/controllers as agent tools via MCP v2 — all inside sealed wrappers and
ABAC with tenant scopes.

**Depends on:** M0–M10. **Enables:** M12 (derivation); the upload path in
`useUpload` can carry progress once uploads land.

**Out of scope (deferred):** `@kwivajs/panel`, `@kwivajs/ui-kit` (moved to M12);
i18n; `PAT`/agent human–machine auth beyond MCP; any non-Postgres search
engine; direct HTTP upload parsing in `@kwivajs/http` (M11b covers the _storage
contract_ only; the multipart parser lands with the UploadedFile work, not here).

---

## Batch 11.1 — `cache` and `kv` stores in `@kwivajs/core`

**ADR:** `ADR-0019`

**Description:** Keyv-backed stores in `@kwivajs/core` (sealed engine; memory by
default, sqlite/file persistence, optional redis/postgres peers), single-flight
stampede, tenant-prefixes, `invalidateTags()`, dev behavior.

### Checklist

- [x] `packages/core/src/store/keyv-adapter.ts` — the **only** file importing
      `keyv`/`@keyv/*`; `StoreDriver` interface preserved inside.
- [x] `src/cache/{cache.ts, index.ts}` in `@kwivajs/core` and
      `src/kv/{kv.ts, index.ts}` — Kwiva facades (TTL, tags, singleflight,
      tenant prefixes) over the Keyv-backed driver.
- [x] `packages/core/src/context/tenant-als.ts` — tenant scope ALS
      (`runWithTenant` / `currentTenantId`); wired by `@kwivajs/http`'s
      beforeHandle once auth+tenancy are in; falls back to `undefined`.
- [x] Config sections: `cache` / `kv` (validators + wired into
      `loadConfig` with memory fallbacks).
- [x] Tenant prefix: applied when ALS scope set; disabled otherwise.
- [x] `cache.wrap/remember` — concurrent callers share one factory execution
      (singleflight); `swr` serves stale and refreshes in-background when
      the host provides `waitUntil` (else blocks once).
- [x] Unit tests (`bun test`): memory round-trip, TTL expiry, singleflight
      (exactly one factory call), tag invalidation, tenant isolation,
      sqlite driver persistence across restart (bun:sqlite), JSON/Date
      value round-trip. No network in CI.
- [x] Docs: `10-database.md#cache`, `11-server.md#caching` (real backing of
      route rules + model invalidation), `02-naming-and-brand.md#vocabulary`.

### Commands

```bash
bun test
echo "booting dev stack:" && bun run typecheck && bun test
```

### Commit

```
feat(core): cache and kv stores with tag invalidation + tenant scoping
```

---

## Batch 11.2 — `@kwivajs/storage` (files-sdk)

**ADR:** `ADR-0018`

### Checklist

- [x] Scaffold `packages/storage/` (`package.json`, `tsconfig.json`, workspace
      dependency `@kwivajs/core`, dep `files-sdk@^3.1.2`).
- [x] ESM-only; `src/storage/files-adapter.ts` is the **only** file importing
      `files-sdk*` (engine-seal gate updated).
- [x] Disks config in `src/config/storage.ts` (`defineConfig`); `drivers`
      `local|memory|s3|gcs|azure|vercel-blob`; static closed registry;
      unsupported → `STORAGE_INVALID`.
- [x] API: `storage.disk().put/get/head/exists/delete/list/listAll/copy/move`,
      `url`, `signedUrl`, `signedUploadUrl`, `file(key)`; error mapping to
      `STORAGE_*`; capability checks (`signedUrl` max 7d).
- [x] Tenant prefix (ALS) and public/private visibility semantics;
      `storage/` gitignored; `public/` exposure only when `publicUrl` set.
- [x] `storage.fake()` + assertions (`assertExists`, `assertMissing`,
      `assertUploaded`, `assertDeleted`).
- [x] `assetUrl()` — hashed assets manifest for build output.
- [x] `kwiva storage:sync <from> <to> [--prune] [--dry-run]`, `kwiva doctor`
      storage connectivity check, `kwiva storage:clear`.
- [x] Integration test on **memory adapter** (no network).
- [x] Docs: package map, catalog, `data/02-storage` parity, tenancy sections.

### Commands

```bash
bun install
bun run typecheck && bun test
```

### Commit

```
feat(storage): @kwivajs/storage package over files-sdk (sealed)
```

---

## Batch 11.3 — Declarative FTS (`@kwivajs/search` + `@kwivajs/data`)

**ADR:** `ADR-0020`, `ADR-0022`

### Checklist

- [x] Core IR amendment: `options.search` (`ModelSearchOptions`);
      `compileOptions` pass-through; `IR_VERSION` stays 1 (additive-only).
- [x] Migration DSL op `searchable(table, fields, { language? })` in
      `MigrationSchema`; stored generated column + GIN index;
      `migrate:generate` emits it when model declares search.
- [x] Query builder: `.search(term)` + options `{ orderBy, includeRank,
includeSnippet }`; `WHERE search_vector @@ websearch_to_tsquery()`;
      rank ordering by default; `compiler.ts` holds the FTS node;
      hydration emits `searchRank`/`headline` raw.
- [x] Cross-model helper `searchAcross(models, term, limit)` in `@kwivajs/search`
      (no Kysely import; calls `@kwivajs/data` search API); tenant + policy
      pre-filter; merges by normalized rank; documented in API.
- [x] CLI: `kwiva search:reindex [model]` (REINDEX GIN + optional probe),
      `kwiva doctor` search-capability check (pg ≥ 12 — both supported drivers ok).
- [x] PGLite integration test: create/search/hydrate/purge-soft-delete
      exclusion; missing `search` declaration throws `SEARCH_NOT_CONFIGURED`.
- [x] Docs: package map, catalog (model option + `.search()` + migrate
      workflow), `10-database.md`, `04-stack-decision.md`.

### Commands

```bash
bun test packages/data
```

### Commit

```
feat(search): Postgres FTS via model search declarations (ADR-0020/0022)
```

---

## Batch 11.4 — `@kwivajs/mcp` (MCP v2)

**ADR:** `ADR-0021`

### Checklist

- [x] Scaffold `packages/mcp/` (deps: `@kwivajs/core`, `@kwivajs/http`,
      `@kwivajs/auth`, `@kwivajs/data`; dep `@modelcontextprotocol/server@^2`).
- [x] Sealed `mcp-adapter.ts`; `createMcpHandler({ responseMode: "json" })`;
      `registerTool` only; no v1 package.
- [x] Model tool generation from config opt-in list (`mcp.models`);
      `{model}_{list,get,create,update,delete}` via existing REST handlers;
      controller tools `{controller}_{action}`.
- [x] Per-request ALS re-entry (auth + tenant); ability checks `{resource}.{action}`;
      `isError` tool errors (never 500); rate limiter.
- [x] `defineMcpTool({ description, input, ability, handler })` +
      `src/app/mcp/tools/` discovery; const suffix **`Tool`**.
- [x] stdio transport (`kwiva mcp`) + HTTP mount (`/mcp`); `GET` → 405;
      auth=none only for stdio; `Session` denied when mismatched.
- [x] `kwiva mcp:print-config` and `kwiva doctor` MCP check.
- [x] In-process agent test (`@modelcontextprotocol/client` provided by
      devDependency): list/call success, policy denial, tenant isolation,
      validation → tool error, readOnly mode hides mutation tools.
- [x] Docs: package map, catalog, `11-server.md#mcp`, agent-config sample.

### Commands

```bash
bun install
bun run typecheck && bun test
```

### Commit

```
feat(mcp): @kwivajs/mcp over MCP v2 — models/controllers as agent tools
```

---

## M11 gate

```bash
bun run typecheck && bun test && scripts/ci-validate.ts
```

plus the feature tests named in each batch.

### What DONE looks like

- `kwiva create` output typechecks with `src/config/{cache,kv,storage,mcp}.ts` present.
- Both drivers proven on PGLite; no network in CI.
- `files-sdk` / MCP SDK appear only in their wrapper packages
  (engine-seal gate).
- Docs (map, catalog, 10/11-server, README, AGENTS.md) reflect the new
  package-to-owner lines.
- One example folder exercises upload + search + MCP in `examples/todo-app-m3`.
