---
title: ADR-0012 — Client stack: Eden Treaty + TanStack Query behind @kwivajs/client
status: Accepted — amended by ADR-0013 (2026-10-01)
date: 2026-10-01
scope: @kwivajs/client
---

> **Amended by ADR-0013 (2026-10-01).** `@kwivajs/client` still owns the Eden
> Treaty and TanStack Query engines, the typed proxy, and the hook surface —
> but the entry point is the config-built `client` singleton, not the
> `defineClient` factory (superseded by ADR-0013). Body wording below updated
> to match; engine decisions stand.

# ADR-0012 — Client stack: Eden Treaty + TanStack Query behind `@kwivajs/client`

## Context

ADR-0006 fixed the client's **surface** — `defineClient`, the typed proxy, and
the five data hooks — but not the engines beneath it: what transports the
typed calls, and what backs the cache. `docs/research/06-tanstack-query.md`
already records TanStack Query as the intended hidden engine for the data
hooks, and ADR-0011 makes Elysia the server the client talks to, which brings
Eden Treaty (Elysia's official typed client) into scope as the transport.

The package placement itself was drifting: `06-package-map.md` and M4 batch 4.3
said `defineClient` had been "absorbed into `@kwivajs/ui`", while ADR-0006's
scope, `03-architecture-overview.md`, `05-responsibility-matrix.md`,
`09-client.md`, and `11-server.md` all treat `@kwivajs/client` as its own
package (`import { defineClient } from '@kwivajs/client'`).

## Decision

- **Standalone package.** `@kwivajs/client` is a package, resolving the drift:
  it is the owner of the config-built `client` singleton (ADR-0013), the typed
  proxy, the data hooks, and the
  WebSocket hooks. `@kwivajs/ui` depends on it (`03-architecture-overview.md`
  package topology); the "absorbed" wording is removed from
  `06-package-map.md` and M4.
- **Transport — Eden Treaty.** `@elysia/eden` (`treaty<T>()`) is embedded in
  `@kwivajs/client` as the transport over the ADR-0011 route types: the typed
  proxy (`client.PostsController.get(...)`) and the WebSocket link both ride
  Eden — no codegen, no bespoke RPC protocol. The Eden version is pinned to
  the application's Elysia line and updated in lockstep with ADR-0011.
- **Cache — TanStack Query v5.** `@tanstack/react-query` is embedded in
  `@kwivajs/client` as the cache behind the five hooks (`useResource`,
  `useList`, `useMutation`, `useInfiniteList`, `invalidate`): each hook's
  `queryFn` is the Eden-backed call, query keys derive from route id +
  arguments (identical calls share one entry; invalidation targets route
  families), full option passthrough (`staleTime`, `gcTime`, `enabled`, …),
  and SSR de/rehydration binds server prefetch to first client render — the
  semantics `09-client.md` already documents.
- **Seal**: `@elysia/eden` and `@tanstack/*` are imported only inside
  `@kwivajs/client`. App code and other packages never import them; React stays
  app-facing (peer dependency), importable in `@kwivajs/ui` and
  `@kwivajs/client` (both export hooks).
- **No router engine.** The router is unchanged: Kwiva keeps its owned,
  zero-dependency router whose ergonomics are modeled on the reference
  research (`docs/research/04-tanstack-router.md`, reference-only — kept
  verbatim). Nothing in this ADR adds, removes, or re-models it.

## Rationale

- **The research already approved both engines.** TanStack Query was recorded
  as the hidden engine behind the data hooks; Eden is the official client for
  Elysia routes, consuming the same `typeof app` inference ADR-0011 provides.
- **One owner per package** (`05-responsibility-matrix.md` boundary rule): the
  client package owns the client entry point (the config-built singleton) and
  its engines; `@kwivajs/ui` owns
  pages and rendering and merely depends on the client.
- **Surface untouched** beyond ADR-0013: ADR-0006's hook set and examples
  remain the contract, with `defineClient(...)` replaced by the singleton
  import; this ADR changes only what is sealed beneath them.
- **Kwiva-owned types at the boundary.** Eden and Query types never leak:
  every export carries an explicit Kwiva return type (engineering standard,
  rule 3), keeping the swap path open (ADR-0009).

## Consequences

- M4 creates `packages/client` (batch 4.3 builds the singleton and typed
  proxy there, batch 4.4
  moves the hooks there); the M0 scaffold gains a `client` package stub; the
  feature catalog's ownership row for the client surface becomes `client`.
- The engine-seal gate learns two seal groups: `@elysia/eden` and
  `@tanstack/*` → `@kwivajs/client`; `react` → `@kwivajs/ui` and `@kwivajs/client`.
- Version coupling: `@elysia/eden` tracks the app's Elysia line (ADR-0011) —
  both are bumped together or the typed surface breaks at compile time, which
  is the failure mode we want.
- Hydration data shape (de/rehydrate) becomes part of the SSR contract that
  M4's renderer and `09-client.md#server-rendering` depend on.

**Related**: ADR-0006 (superseded by ADR-0013), ADR-0009, ADR-0011, ADR-0013,
`docs/research/06-tanstack-query.md`,
`docs/research/04-tanstack-router.md` (unchanged), `docs/plans/elysia-stack-revision.md`,
`docs/framework/09-client.md`
