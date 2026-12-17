---
title: ADR-0006 — defineClient, the typed client factory
status: Superseded by ADR-0013 (2026-10-01)
date: 2026-09-19
scope: @kwivajs/client
---

> **Superseded by ADR-0013 (2026-10-01).** The `defineClient` factory is
> removed; the client is built from the `client` section of `src/config/` and
> exported as a singleton from `@kwivajs/client`. Kept for history.

# ADR-0006 — defineClient, the typed client factory

## Context

The framework's end-to-end type safety (ADR-0011) needs a single, well-named
entry point that turns served routes into a typed client, and that same entry
must also provide the data hooks (resource reads, list reads, mutations,
infinite lists, and cache invalidation) for UI code. A stable name and shape
matters because it is what docs, generators, and every example teach first.

## Decision

The client package is **`@kwivajs/client`** and its factory is **`defineClient`**.
`defineClient(url, options?)` — where `options` cover headers, fetch adapter,
credentials, and cache defaults — returns a proxy whose methods are typed from
the served routes: `client.posts.get(id)` maps to the `posts.get` route with its
input and output contracts applied. The returned client also exposes the data
hooks — `useResource`, `useList`, `useMutation`, `useInfiniteList`, and
`invalidate` — bound to the same API definition. The `defineClient` name and the
object it returns are used consistently across the docset, CLI generators
(`kwiva make:client`), and examples.

## Rationale

- One canonical factory keeps the client surface teachable in a sentence and
  prevents a proliferation of half-compatible client helpers in apps.
- Hooks reuse the exact route typing as direct calls, so UI reads and mutations
  cannot drift from the API.
- The factory composes cleanly with `defineApp`: the same base URL and auth that
  serve the app configure the client.

## Consequences

- Direct RPC calls and UI data hooks share one type source and one revision to
  upgrade.
- Client configuration is explicit and forward-compatible (headers, adapters,
  credentials) without changing call sites.
- Anything the server exposes becomes immediately callable and type-checked from
  the client.
