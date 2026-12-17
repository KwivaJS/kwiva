---
title: ADR-0073 — Panel RPC surface
status: Accepted
date: 2026-12-14
scope: @kwivajs/panel, @kwivajs/http
---

# ADR-0073 — Panel RPC surface

## Context

Panel needs non-CRUD operations (actions, imports, exports, metrics, search,
notifications, preferences, saved views, comments, attachments, audit, health),
but CRUD already belongs to the app's REST surface. Adding a second CRUD API
inside Panel would split permissions, query semantics and the typed client.

## Decision

D1 — All non-CRUD operations live under `{base}/_rpc`. CRUD continues to use the
app's REST surface; Panel never creates a second CRUD API.

D2 — The endpoint set is `POST action`; `POST import` and `GET import/:id`;
`POST export`, `GET export/:id`; `POST metrics`; `GET search`; `GET
notifications` and `POST notifications/read`; `GET/PUT preferences`; `GET/POST
views`; `POST comments`; `POST attachments`; `GET audit`; `GET health`.

D3 — `@kwivajs/panel/server` exports `createPanelController`, `validatePanelConfig`,
`buildPanelContext` and `createPanelRouter`, plus internal adapters and runners
(audit sink, policy scope, action runner, import runner, export runner, metric
runner, preference store, search service, notification service).

D4 — Every endpoint is guarded by the ability ladder, CSRF-protected through the
existing session middleware, rate-limited, tenant-scoped and audited.

D5 — Restore and purge of trashed records are RPC actions, and aggregates are
RPC; Panel adds no CRUD route of its own.

D6 — RPC routes are boot-mounted controller routes included in the route tree and
`route:list`, so the typed client covers them (`client.PanelController.action`).

## Consequences

Positive:

- One CRUD API with unchanged REST semantics for apps and external clients.
- The non-CRUD surface is explicit, enumerable and reviewable in one place.

Trade-offs:

- The RPC surface must be secured and rate-limited endpoint by endpoint.
- Typed coverage depends on boot controllers being collected into the route tree
  (V-24).
- Polling endpoints (`import/:id`, `export/:id`) need job backing and progress
  storage.

## Alternatives considered

- **Everything over RPC, including CRUD.** Rejected: it duplicates REST and
  abandons the existing model permission mapping.
- **A separate Panel API service.** Rejected: Panel is a route tree in the app,
  not a second deployment.
- **Server actions or framework functions instead of routes.** Rejected: they
  are not introspectable into `route-tree.gen.ts` or `route:list`.

## References

- [panel.md §4 Routes](../../features/panel.md#4-routes),
  [§7 Server surface](../../features/panel.md#7-server-surface)
- [ADR-0007](ADR-0007-definecontroller-signatures.md) (controller factory),
  [ADR-0011](ADR-0011-elysia-http-engine.md) (HTTP engine),
  [ADR-0014](ADR-0014-file-based-routes.md),
  [ADR-0139](ADR-0139-public-api-standard.md) (request context)
- Gates: `bundle-split.test.ts`, `browser-imports.test.ts`
- Verification: V-06, V-08, V-24
