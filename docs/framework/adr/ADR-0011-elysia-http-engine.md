---
title: ADR-0011 — Elysia as the HTTP server and route engine
status: Accepted
date: 2026-10-01
scope: @kwivajs/http
---

# ADR-0011 — Elysia as the HTTP server and route engine

## Context

ADR-0001 gave `@kwivajs/http` an owned Bun.serve dispatch pipeline and ADR-0002
gave it oRPC as the route/RPC core. Before any implementation exists (M3 has
not started), the engine choice is revised.

The docset was already shaped like Elysia: the request lifecycle
(`11-server.md#request-lifecycle`) mirrors Elysia's hook names (`onRequest`,
`onParse`, `onBeforeHandle`, `onAfterHandle`, `onResponse`, `onError`), the
route-builder examples mirror Elysia routes, and the archived research
(`docs/research/07-elysia.md`) records that Kwiva's pipeline, controller
shapes, and test-suite split were modeled on Elysia deliberately. Owning
Bun.serve and oRPC therefore means re-implementing — and maintaining — what
Elysia already ships: context composition, cookies, validation wiring, error
handling, route manifests, WebSocket support, and type inference.

## Decision

`@kwivajs/http` embeds **Elysia** as the HTTP framework and route/WebSocket
engine:

- **Version**: the v2 line — pin `elysia@^2.0.0-beta` (beta channel until v2
  stabilizes; `1.4.30` is the current stable fallback). Re-verify stability and
  the `@elysiajs/*` plugin ecosystem at M3 before implementation lands.
  - _M3 re-verify (2026-10-07):_ `^2.0.0-beta` resolves to the `2.0.0-exp.*`
    line, whose hook API is rewritten (no `on*` methods) and breaks the 1:1
    lifecycle mapping — rejected. Pinned exact `2.0.0-beta.30` (beta channel
    tip, full hook API verified on Bun 1.4/Windows). The `1.4.30` fallback was
    not needed.
- **Bun stays the runtime and package manager.** Elysia runs on Bun.serve
  under the hood, but Kwiva code no longer imports `Bun.serve` (or any `bun`
  runtime API) inside `@kwivajs/http`; Bun.SQL in `@kwivajs/data` (ADR-0010) is
  unaffected.
- **Route contracts stay Standard Schema.** `input`/`output` schemas are
  declared with **Valibot by default** (app-facing, like React: apps may
  `import * as v from 'valibot'`); Zod and any Standard Schema implementation
  remain permitted. Elysia v2 consumes Standard Schema uniformly — TypeBox
  (`t`) is never used in Kwiva code or docs.
- **The app-facing surface is unchanged.** `defineController`,
  `defineMiddleware`, `defineRoute` (ADR-0007), `defineApp`, and the `api`
  route builder compile down to Elysia routes and plugins; the documented
  lifecycle maps 1:1 onto Elysia's hooks; `api.ws(path, handler)` compiles to
  an Elysia `.ws()` route with the async-generator handler the docset already
  documents; async-iterable handlers stream via Elysia responses; `app.handle`
  (fetch) is the web-standard entry point that the dev edge and tests invoke.
- **OpenAPI** stays generated from Kwiva's route manifest (default);
  `@elysiajs/openapi` is an option to evaluate at M3, not a commitment.
- **Logging and traces are unchanged**: evlog (ADR-0004) remains the logger;
  Elysia lifecycle events feed the existing OTel stage spans — no second
  logging path.
- **Seal**: `elysia` is imported only inside `@kwivajs/http`; `@orpc/*` leaves
  the dependency graph entirely.

This ADR **supersedes ADR-0001 and ADR-0002**, and supersedes the
"Kwiva never imports `elysia`" stance recorded in
`docs/research/07-elysia.md` (the research file stays verbatim as provenance).

## Rationale

- **The shapes already match.** Research proved the lifecycle, controller, and
  client model were Elysia-derived; embedding Elysia trades a maintained
  reimplementation for the engine those shapes were copied from.
- **Two engines become one.** The dispatcher and the route core collapse into
  a single sealed import, shrinking M3's surface and one whole seam.
- **Platform-standard edge preserved.** ADR-0001's core promise — handlers see
  standard `Request`/`Response`, testable in-process — still holds: Elysia is
  built on exactly that edge, on Bun.serve, beneath the seal.
- **Standard Schema breaks the validator lock-in.** Valibot-by-default keeps
  contracts app-facing and engine-neutral; the validator can change without
  touching the engine, and vice versa.
- **Swap path intact** (ADR-0009): everything engine-specific sits behind
  `@kwivajs/http`'s files, so replacing Elysia later remains a package-internal
  change.

## Consequences

- **M3 batches are rewritten**: the Bun.serve dispatcher batch becomes an
  Elysia server bootstrap (`createServer` composes the Elysia app; `app.handle`
  is the entry); the oRPC route-builder batch becomes compilation of
  `defineController` routes to Elysia routes; pipeline, WS, SSE, and OpenAPI
  batches reference Elysia hooks instead of oRPC. No later milestone's surface
  changes (M4–M8 build against `defineController`, the config-built `client`
  singleton (ADR-0013), and `definePage`).
- **Engine-seal gate**: learns `elysia` (only `@kwivajs/http`); the `@orpc/*`
  row is replaced; the raw `'bun'` row narrows to `@kwivajs/data` (`SQL` only).
- **Beta-channel risk**: pinned range plus an explicit M3 re-verify gate; if
  v2 is not stable by M3, fall back to `1.4.30` — the surface does not depend
  on which line ships.
- **Eden must track this Elysia line in lockstep** (client transport, ADR-0012).
- Better Auth integration uses Elysia's documented `app.mount(auth.handler)`
  pattern when M5 lands (`docs/research/09-better-auth.md`).

**Related**: ADR-0001 (superseded), ADR-0002 (superseded), ADR-0004,
ADR-0006, ADR-0007, ADR-0009, ADR-0012,
`docs/plans/elysia-stack-revision.md`, `docs/research/07-elysia.md`

## Amendment (V1 page dispatch)

Elysia remains the HTTP engine for controllers, WS, SSE, OpenAPI, static assets,
and the generated asset directory. It no longer decides page precedence:
`createPagesController` now registers the generated page patterns as dispatch
hints to **one** owned handler, plus a `/*` fallback for not-found. Ranking,
param extraction, and nested layout composition are performed by `@kwivajs/ui`'s
`matchRoute`. This preserves the engine seal and resolves the collision where a
broad app route such as `/:id` otherwise outranks Elysia's `/*` wildcard.,
`docs/framework/11-server.md`
