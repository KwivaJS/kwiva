---
title: ADR-0019 — @kwiva/core owns cache and KV stores (Keyv engine)
status: Accepted — amended 2026-11-06 (Keyv v6)
date: 2026-11-06
scope: @kwiva/core
---

# ADR-0019 — @kwiva/core owns cache and KV stores

## Context

Route rules (`11-server.md#caching`), model invalidation (`invalidateTags`)
and tenancy (`cache: { scoped: true }`) all require a response cache. Nothing
implements it. Two primitives are needed:

- **Cache** — TTL values, tag index, bulk invalidation, single-flight stampede
  protection.
- **KV** — the minimal unstructured store for queues, session caches and
  ephemeral locks, with no tags.

A separate wrapper package would force every package to depend on it or import
engines directly. Core is the graph root with zero dependencies, so the stores
belong there (like evlog and the ALS scopes).

## Decision

### D1 — Superseded: engine is Keyv v6, sealed in `@kwiva/core`

The original decision (framework-owned `StoreDriver`, no engine) is superseded:
**Keyv** (keyv.org, v6) is the cache/KV engine, sealed inside `@kwiva/core`.

- `keyv` is a runtime dependency of `@kwiva/core`, imported **only** in
  `packages/core/src/store/keyv-adapter.ts` (the sole file touching `keyv`
  and `@keyv/*`; engine-seal gate owns them).
- One internal `StoreDriver` interface still fronts the facades — app code
  and other packages never see Keyv types. Swapping engines later stays a
  one-file change.
- Adapters are selected from the **closed `driver` registry in config**;
  each adapter subpath is dynamically imported, so unused providers are
  never bundled:
  - `memory` → Keyv's built-in `KeyvMemoryAdapter` (default).
  - `sqlite` (alias `file` — dev persistence under `file.dir`) →
    `@keyv/sqlite` using `bun:sqlite` under Bun, `node:sqlite`/better-sqlite3
    elsewhere. Runtime dependency of `@kwiva/core`.
  - `redis` / `postgres` → `@keyv/redis` / `@keyv/postgres`, optional
    peer packages (documented in the storage docs; `kwiva doctor` reports
    a missing peer instead of a raw `ERR_MODULE_NOT_FOUND`).
- Tenant prefixing, TTL, namespaces, `checkExpired` and serialization live
  on Keyv; the **Kwiva facades** (`cache.*`, `kv.*`) keep tag invalidation,
  singleflight, and tenant key qualification (D2/D3 unchanged).

### D1-original — Framework-owned `StoreDriver` (superseded)

The original design kept two bundled drivers (`memory`, `file`) with no
external engine. Memory/file implementations are removed; the seam moves to
Keyv adapters (above). The `StoreDriver`/`StoreEntry` contract survives as
the internal boundary, so this amendment does not change the public surface.

### D2 — `cache` API (tag-aware, stampede-safe)

```ts
cache.get(key)                                   // miss → undefined
cache.set(key, value, { ttl?, tags? })           // defaults from config
cache.delete(key)
cache.remember(key, fnOrFactory, { ttl?, tags? })
cache.wrap(key, fn, { ttl?, tags?, swr? })       // alias; swr serves stale while refreshing
cache.invalidateTags(tags)
```

- **Tags**: value payloads on `/tags/{tag}` lists; invalidation deletes both
  payload and tags index atomically wrt the store operations.
- **single-flight**: concurrent `wrap` callers share one factory execution;
  waiters receive the same (cached) value; `swr: true` returns the stale entry
  immediately and refreshes in background (`ctx.waitUntil`).
- **tenant scoping**: when a tenant scope is active, keys are prefixed
  `{tenantId}:` automatically (escaped when the tenant id contains `:`).
- Managed values are JSON-safe (`undefined` values are normalized to `null`
  in dev with a debug log; `Date` and `Uint8Array` round-trip).

### D3 — `kv` API (minimal, no tags)

```ts
kv.get(key); kv.set(key, value, { ttl? }); kv.delete(key); kv.has(key);
kv.namespace(name)                               // namespaced key prefix for app code
kv.clear()                                       // current namespace only
```

Separate namespace from `cache` so pending-queue entries and tagged cache
entries never collide.

### D4 — Configuration

- `src/config/cache.ts` → struct `CacheConfig`: `driver`
  (`memory`|`sqlite`|`file`|`redis`|`postgres`; `file` aliases `sqlite`),
  `prefix` (default `"kwiva"`: `kwiva:{section}:{key}`), `defaultTtl`
  (ms, default 60 000), `tags` (bool, default `true`),
  `file.dir` (sqlite dev file, `./var/cache`), `url?` (redis/postgres
  connection string; falls back to `CACHE_URL` / `DATABASE_URL`).
- `src/config/kv.ts` → `KvConfig`: `driver`, `namespace`, `defaultTtl`,
  `file.dir`, `url?`.
- `loadConfig` owns both sections; absent files fall back to memory.

### D5 — Tenancy integration

Prefix composition: `{tenantId}:{prefix}:{section}:{key}` when tenant scope is
active, else `{prefix}:{section}:{key}`. `invalidateTags(["posts"])` inside a
tenant scope purges that tenant's tagged keys only — the index is scoped too.

### D6 — No cache for `Set-Cookie`

The HTTP response cache (route-rules layer) continues to refuse to cache
session-bearing responses; `private` session headers are never stored. The
`Cache-Control` surface is untouched.

### D7 — Dev behaviour

Dev default driver is **memory** (fastest, zero disk). `KWIVA_CACHE=sqlite`
(or `cache.driver` in `src/config/cache.ts`) enables restart-persistent dev
caching via a SQLite file. Cached values are never returned for
`Set-Cookie` responses; cache failures log through evlog and degrade to
misses rather than 500s.

## Rationale

- Core root means zero dependency cost and correct tenancy via existing ALS.
- Two primitives mirror universal needs; Laravel's `cache`/`repository` pairing
  proves the split — cache = tagged/TTL entry, kv = raw store.

## Consequences

- `@kwiva/core` grows `cache` and `kv` domains; `ConfigDefinition` additive.
- Route-rule caching (M11c), model invalidation, and `kwiva dev --cache` all
  build on this surface — no second store allowed.
- `keyv@^6`, `@keyv/sqlite` are runtime deps of `@kwiva/core`;
  `@keyv/redis` / `@keyv/postgres` are optional peers.
- No retention in repo changes except this ADR.

**Related**: ADR-0004 (logger wraps the store events), ADR-0013,
`docs/framework/11-server.md#caching`, ADR-0022.
