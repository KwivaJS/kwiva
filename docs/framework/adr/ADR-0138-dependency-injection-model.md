---
title: ADR-0138 — Dependency injection model: boot singletons and per-request resolvers
status: Accepted
date: 2026-12-06
scope: @kwivajs/core, @kwivajs/http, @kwivajs/testing
---

# ADR-0138 — Dependency injection model

## Context

Kwiva uses container-like vocabulary — `AppContext.services`, `AppContext.resolve`,
`defineService`, `loadService` — while having no container. A developer who
expects constructor injection, auto-wiring, or a configurable container reads
the wrong mental model into the API. During v1 benchmarking, `ctx.services`
was assumed to exist on the request context; it does not. Services live on the
app context, and per-request values are installed under their own names.

The current implementation already has a coherent, typed model:

- `defineService()` factories are discovered by const name, bound with
  `bindServiceName()`, and instantiated once per kernel by `instantiateServices()`.
  `createKernel({ services })` replaces a discovered factory by name.
- `defineApp({ resolve })` pairs are merged with `createKernel({ resolve })` and
  run per request by `applyResolvers()` after middleware, model bindings,
  authorization and hooks, inside the established auth scope.
- `loadService(Factory, source?)` resolves the typed API from an explicit app
  context, a request-shaped source, or the ambient `runWithContext()` scope.

## Decision

D1 — Kwiva's injection contract is **explicit boot singletons plus per-request
resolvers**. Services are kernel-owned singletons created from factories; a
request gets values through named resolvers. There is no reflective container,
no metadata, no decorator-based registration, and no auto-wiring for v1.

D2 — Overrides are explicit and name-keyed: `createKernel({ services: { Name:
factory } })` replaces the discovered factory for `Name`; `bootAppFromRoot({
services })` and `withApp({ services })` fill the instance bag after
instantiation. An app cannot silently lose a service by misspelling a name —
the bag is typed (`ServicesOf<F>` / `ServiceBag`) and a wrong key is a type
error under strict TypeScript.

D3 — Per-request resolvers are declared as `[name, (ctx) => value]` pairs and
installed on the request context as `ctx.<name>`. They run after middleware,
bindings, authorization and route hooks, and inside the auth scope established
by middleware, so a resolver may read `ctx.user` / `ctx.bound`. The same
resolvers serve HTTP and WebSocket upgrade paths.

D4 — Construction-time service cycles are a non-feature. A factory receives
the app context at boot, and a service that needs another service calls
`loadService()` at **call time** (or reads `context.services`). This keeps core
dependency-free and avoids a resolution algorithm.

D5 — The request context has no `services` member. Use `loadService(Factory)`
(or `ctx.context.services`) from a request, and `ctx.ctx` — the app context on
`ListenerContext` — from a listener. Documentation and examples must use those
spellings; a new `ctx.services` field on the request context is not part of
this decision.

D6 — This is a documentation and typing decision. No new engine, no new
package, no new app-facing `defineX`, and no change to the frozen model IR.

## Consequences

- One documented answer to injection questions, with a typed override and a
  typed per-request seam.
- Service tests can override a boot singleton or pass resolver values without
  a container or a global registry.
- Apps that want a full DI container can integrate one at the composition root;
  Kwiva does not wrap or seal one.
- The vocabulary in docs and error messages is fixed here; a later container
  would require an ADR that supersedes D1.
