---
title: ADR-0001 — Bun.serve as the HTTP server runtime
status: Superseded by ADR-0011 (2026-10-01)
date: 2026-09-19
scope: @kwivajs/http
---

> **Superseded.** Replaced by `ADR-0011-elysia-http-engine.md` before any
> implementation began (M3). Kept as the historical record of the original
> engine decision; the dispatcher design it describes is no longer authoritative.
> Elysia runs on Bun.serve beneath the seal, so Bun remains the runtime.

# ADR-0001 — Bun.serve as the HTTP server runtime

## Context

Kwiva is a batteries-included full-stack TypeScript framework: a single
application process serves a typed HTTP+RPC API and, in later milestones,
rendered pages. The server foundation therefore carries the whole product: it
must boot in milliseconds, run as one deployable process with a small footprint,
expose request/response handling close to the platform standard (Web
`Request`/`Response`), and stay testable without binding to a specific runtime's
surfaces. The framework also promises that application code never touches the
server engine directly.

## Decision

`@kwivajs/http` owns the HTTP server and is built on **Bun.serve** as the
connection and HTTP dispatcher. The dispatcher converts each incoming request
into a normalized `Request`, runs it through the request pipeline
(`11-server.md#request-lifecycle`), and produces a `Response`. Server startup,
routing, and lifecycle orchestration are reachable from `defineApp` and the
`kwiva` CLI; application code and other framework packages never import
`Bun.serve` or other runtime APIs. The Bun import lives only inside
`@kwivajs/http`.

## Rationale

- The platform-standard `Request`/`Response` contract keeps the pipeline
  transport-agnostic: the same handlers run in-process for tests, behind a dev
  server, and in production.
- A single-process runtime makes dev experience, deployment, and serverless-style
  deployment one conceptual model rather than several.
- Wrapping the engine in one package keeps the swap path (ADR-0009) a one-file
  concern.

## Consequences

- The framework runs on any Bun-supported platform without an extra reverse proxy
  or adapter layer for development and small-to-medium deployments.
- Request handling is unit-testable by invoking the pipeline with plain `Request`
  objects, with the dispatcher as a thin edge.
- All engine-specific behavior is contained in `@kwivajs/http`; performance tuning
  and upgrades happen inside that package only.
- Every HTTP surface (routes, middleware, sessions, pages) ultimately returns a
  standard `Response`, so the edge stays minimal and fast.
