# ADR-UI-015 — Route cache and prefetching

Status: Accepted

## Context

The browser route cache is a module-global `Map` keyed by `identity + pathname + sorted search` (or `loaderDeps` fingerprint), with stale/gc windows, in-flight dedupe, and identity scoping. It has no bound, no tenant dimension, and no background revalidation. `prefetchRoute` executes full server loaders; `Link` prefetch is unwired by default; `page.preload` is dead.

## Problem

What are the cache's scope, ownership, lifetime and eviction, and when is prefetch permitted?

## Constraints

Per-tab memory only; must never serve one user's or tenant's data to another; prefetch must not surprise the server with expensive work; no new engine.

## Considered options

1. Current unbounded user-scoped map.
2. Bounded LRU with an app-supplied `cacheScope()` (identity + tenant + locale) and explicit prefetch policy.
3. Adopt TanStack Query for route data too.

## Decision

Option 2. `cacheScope()` is folded into the key; the cache is an LRU with a configurable max entry count and byte budget; `staleTime`/`gcTime` stay. Prefetch is opt-in (`prefetch: "intent" | "viewport" | false`), GET-only, deduped, cancelled on navigation, and documented as executing loaders. `preload` is either implemented through this policy or removed. The UI cache stays separate from the query cache; the two are bridged only by the seed.

## Rationale

Option 1 has a real cross-tenant risk and unbounded memory; option 3 would merge two different lifetimes and add an engine to the router.

## Consequences

- Tenant-safe navigation.
- Predictable memory.
- No surprise server work.

## Rejected alternatives

1, 3 as above.

## Migration implications

Default scope includes tenant when the app supplies the hook; existing keys change only with a scope change (cache cleared at hydration, so no stale reads).
