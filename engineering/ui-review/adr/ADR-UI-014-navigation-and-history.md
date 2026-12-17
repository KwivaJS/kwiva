# ADR-UI-014 — Navigation and history

Status: Accepted

## Context

Committed visits write a namespaced `history.state.__kwiva` snapshot containing props, layoutData and head. Popstate restores the snapshot without a fetch, or performs a replacing visit. Blockers run only for `visit()`, not popstate. `Link` intercepts same-origin left-clicks but drops the hash.

## Problem

What belongs in history state, and which navigation sources must honor blockers?

## Constraints

Browser history is structured-cloned and size-limited; the app may share entries with other code; back/forward must never show a blank shell.

## Considered options

1. Full payload snapshots (current).
2. Minimal snapshots pointing at the route cache.
3. No snapshots; always refetch on popstate.

## Decision

Option 2. History entries store `{version, url, cacheKey, scrollY, routeId?}`. Popstate restores from the cache when the key is fresh; otherwise it performs a replacing visit. Blockers run for every navigation source, including popstate (cancel restores the previous URL via `history.forward()`/`replaceState`). Hash fragments are preserved on soft visits. `Link` keeps plain-anchor semantics unchanged.

## Rationale

Full snapshots duplicate the cache and can exceed quotas or retain sensitive data after logout; always refetching loses instant back/forward. A key is small, cloneable, and cache-managed.

## Consequences

- History is small and contains no page secrets.
- Back/forward is instant while the cache entry lives.
- Blockers are honored uniformly.

## Rejected alternatives

1 (quota/leak), 3 (slow, loses scroll and form state intent).

## Migration implications

Snapshots from the previous version still parse (version 1 read path kept for one major); new entries use the slim shape.
