# 09 — Data Loading, Prefetching and Route Cache

## 1. Loader execution semantics

- Loaders run only on the server (document and envelope). The client receives
  data; it never executes loaders (`navigation/visit.ts`).
- One loader per page per request; layout loaders run in parallel before the
  page loader.
- Context: `HttpContext` + `layoutData`; search assigned dynamically; no
  `AbortSignal`.
- Errors: control flow mapped; other errors → 500. Error messages are not
  transported to the envelope.
- Redirect: server returns a 302 envelope; the client follows up to 5 with
  `replace: true`.
- Serialization: devalue in the seed, JSON in the envelope. Unsupported
  values throw during serialization.
- Nested loaders: layouts parallel, page sequential after them. There is no
  route nesting beyond layouts + page, so no waterfall beyond layout→page.

## 2. Prefetching

`prefetchRoute(url, events?, staleTime?, options?)`:

- Returns immediately on a fresh cache entry (emits `cache-hit`).
- Otherwise `dedupeRouteFetch(url, () => fetchEnvelope(url))` and stores the
  envelope.
- Errors are swallowed.
- No abort signal, no priority, no `Save-Data`/connection awareness.

`Link` prefetches on hover/focus when `prefetch` is truthy or the global
prefetcher is set. The generated entry never calls `setLinkPrefetcher`, so
hover prefetch is inert unless the app wires it. `page.preload` is declared
but never read.

Safety: prefetch executes the full server pipeline (middleware, beforeLoad,
search validation, layout loaders, page load) with the user's cookies. Expensive
or side-effecting loaders run on hover. Authorization is enforced server-side
(the envelope is 302/404 for unauthorized), but the _cost_ and _side effects_
are not guarded. Cache entries are per user session (not tenant).

## 3. Route cache (`navigation/cache.ts`)

- Storage: module-level `Map<string, CacheEntry>`, entries `{data, at, gcTime}`.
- Key: `identity + NUL + pathname + sorted search` or
  `identity + NUL + pathname + NUL + deps:<stableJson>` when `loaderDeps` is
  provided. Identity is set by `scopeRouteCache` at hydration.
- Ownership: global singleton in the browser tab.
- Lifetime: `staleTime` default 30 s; `gcTime` default 5 min; opportunistic
  sweep on write; expired reads delete.
- Invalidation: `invalidateRoute(url?, deps?)` deletes one key or clears all.
  No tag-based invalidation, no automatic mutation invalidation.
- Size limit: none (no LRU, no max entries).
- In-flight dedupe: `inFlight` map keyed the same way; removed on settle.
- User isolation: identity prefix; `scopeRouteCache` clears on identity change.
- Tenant isolation: **absent** unless the tenant is part of the session id.
- Search/dynamic params: both in the key (deps may replace search).
- SWR: no background revalidation; a stale entry is a miss and refetches.

The five cache layers in the repo, explicitly distinguished:

1. **Browser route cache** (`@kwivajs/ui`) — envelope data per URL/identity.
2. **Browser query cache** (`@kwivajs/client`, TanStack Query) — resource state,
   dehydrated into the seed, persisted by the client package.
3. **Server request-scoped cache** — none in UI; the per-render query client.
4. **Shared server cache** (`@kwivajs/http` response cache) with its own
   `invalidateRoute`.
5. **Build-time cache** — none (Bun hash-based output only).

These are correctly separate implementations but two share the name
`invalidateRoute`, which invites misuse.

## 4. Mutations and revalidation

There is no first-class mutation primitive in `@kwivajs/ui`:

- Pages are GET-only; forms must target `@kwivajs/http` controllers/RPC routes.
- No server action, no form action, no optimistic update, no pending
  submission state, no automatic loader revalidation.
- `@kwivajs/client` provides optimistic mutations for query data, but that is a
  different cache from the route cache; after a mutation, the route cache must
  be invalidated manually (`invalidateRoute`).

Recommendation: do **not** build a data framework. Add a small, explicit
contract:

- `invalidateRoute(url?, deps?)` remains the manual API (rename to
  `invalidateRouteCache` to avoid the collision).
- Optionally expose a `useRouteInvalidation()` helper wrapping it.
- Document the pattern: mutation → invalidate route → navigate/refresh.
- If forms become first-class later, integrate CSRF and the existing HTTP
  pipeline instead of inventing a second transport.

## 5. Findings

High: tenant-unscoped cache; unbounded cache; prefetch executes loaders without
policy; prefetch unwired by default; `preload` dead; history snapshots duplicate
the cache payload.

Medium: no SWR revalidation; no tag invalidation; two `invalidateRoute`
symbols; no mutation integration; no cache persistence (the client package has
persistence for query state only).
