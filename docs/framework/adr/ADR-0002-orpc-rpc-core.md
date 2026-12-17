---
title: ADR-0002 — oRPC as the typed RPC and route core
status: Superseded by ADR-0011 (2026-10-01)
date: 2026-09-19
scope: @kwivajs/http
---

> **Superseded.** Replaced by `ADR-0011-elysia-http-engine.md` before any
> implementation began (M3). Kept as the historical record of the original
> route-core decision; the contract model it describes is no longer
> authoritative — route contracts remain Standard Schema (Valibot by default),
> compiled to Elysia routes.

# ADR-0002 — oRPC as the typed RPC and route core

## Context

Kwiva's API must guarantee end-to-end type safety: a route's input and output
contracts flow unchanged to the client, so a breaking change fails at compile
time on both sides. The route definition must also be the single source of truth
for parsing, validation, typing, request lifecycle phases, and the generated
client call — instead of separate contract files that must be kept in sync.

## Decision

`@kwivajs/http` embeds **oRPC** as the route and RPC core. Every controller route
declares a named input schema, an output (result) contract, and a handler. oRPC
routes compose into the Bun.serve dispatch pipeline (ADR-0001) and drive the
`onParse` and `onTransform` phases of the request lifecycle
(`11-server.md#request-lifecycle`). The same route metadata produces the typed
client surface in `@kwivajs/client` (ADR-0006), so `client.posts.get(id)` is
derived from, and verified against, `posts.get` on the server. oRPC is imported
only inside `@kwivajs/http`.

## Rationale

- Input/output types are derived from the route definition; client and server
  cannot drift because they share the same contract by construction.
- Schema-first routes keep validation and typing in one place, which the request
  pipeline and the CLI's route introspection can both consume.
- The RPC core is a library embedded behind a framework API, matching the
  sealed-engine rule without a bespoke RPC protocol to maintain.

## Consequences

- Route metadata becomes a first-class artifact: it powers types, the request
  pipeline, client generation, and eventually API documentation output.
- Body parsing, input validation, and result serialization share one schema
  source per route.
- Adding a route immediately exposes it to the typed client; the surface stays
  consistent by construction.
