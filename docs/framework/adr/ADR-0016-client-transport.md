---
title: ADR-0016 — Client transport: Eden runtime, Kwiva types, native WebSocket
status: Accepted
date: 2026-10-15
scope: @kwivajs/client
---

# ADR-0016 — Client transport: Eden runtime, Kwiva types, native WebSocket

## Context

ADR-0012 names Eden Treaty the typed transport under `@kwivajs/client`.
Probing against the ADR-0011 stack (Elysia 2.0 beta) showed two facts:

1. **Eden's static types target Elysia 1.x.** `@elysia/eden@1.4.x` infers
   calls from the Elysia 1.x app type; no Eden release supports Elysia 2
   beta. Kwiva's routes are registered imperatively (`mountRoutes` loops),
   so even a compatible Eden could not recover per-route input/output types
   from the app type — they would degrade to `unknown`.
2. **Eden's runtime is version-agnostic.** The treaty proxy builds URLs and
   fetches; verified working against our Elysia 2 beta server (params,
   query, body, per-call `$query`/`$headers`, `{ data, error, status }`
   envelopes, `subscribe` over `.ws()` routes).

Meanwhile Kwiva owns a better type source: route `input`/`output` Standard
Schemas, introspected at codegen time into `route-tree.gen.ts`.

## Decision

### D1 — Eden as runtime transport, Kwiva types on top

`@kwivajs/client` drives an untyped `treaty()` proxy (Eden runtime, sealed
here) through Kwiva's own route-id proxy (`client.PostsController.get({ params
})`). Static types come from the generated route tree
(`ClientRegister` augmentation), not from Eden's Elysia-1.x inference.
Eden upgrades (a future Eden 2 supporting Elysia 2) stay a one-package swap:
the proxy surface does not change.

### D2 — WebSocket over native sockets

Subscription sockets use the platform `WebSocket` (reconnect/backoff owned
by the connection manager, cookie sessions riding the upgrade), not Eden's
`WSClient` — which has no reconnect, backoff, or status model. The sealed
`@elysia/eden` entry in the engine-seal gate is retained for the HTTP
transport (D1).

### D3 — Envelope mapping

Eden `{ data, error }` maps to the framework error shape on failure
(contract `{ error: { code, message, requestId?, fields? } }` when the
server spoke it, status-derived codes otherwise) and throws; `onError`
observes before the throw. Per-call `{ headers, query, fetch }` merge over
config; `credentials` maps to fetch init.

## Rationale

- Types from our own schemas beat types from an incompatible major:
  contract changes surface as compile errors against the route tree.
- Runtime Eden keeps ADR-0012's engine choice (no bespoke RPC protocol,
  no hand-rolled fetch layer to maintain) while the swap path stays open.
- Native WS keeps reconnect semantics (attempts, delay fn, maxAttempts,
  clean-completion vs drop) where Eden offers none.

## Consequences

- `@elysia/eden` + `elysia@1.4` (Eden's peer) live in `@kwivajs/client`
  deps; app code and other packages never import them (engine-seal gate
  unchanged).
- `09-client.md` documents the proxy surface; the Eden-type caveat lives
  here, not in user docs.
- When Eden ships Elysia 2 support, re-evaluate: typed treaty could
  replace the untyped proxy without touching app code.

**Related**: ADR-0012 (engine choice stands, typing clarified here),
ADR-0011, `docs/framework/09-client.md`
