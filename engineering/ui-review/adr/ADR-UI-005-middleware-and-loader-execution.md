# ADR-UI-005 — Middleware and loader execution

Status: Accepted

## Context

Page middleware (`@kwivajs/http` Middleware) and `beforeLoad` both run on the
server before `load`. Current order in `render/route.ts`: middleware →
`beforeLoad` → search validation → layout loaders → page load. Middleware
control flow is uncaught (500). Layout loaders run in parallel and cannot see
each other.

## Problem

One predictable execution order with one error contract, without duplicating
the HTTP middleware system.

## Constraints

HttpContext is the request contract; `beforeLoad` is page-local and typed;
loaders are server-only; control flow must map to HTTP statuses.

## Considered options

1. Keep two independent stages.
2. Collapse everything into HTTP middleware.
3. One executor with ordered stages sharing a single try/catch and a
   `RouteResult` union.

## Decision

Option 3. Stages: `middleware → search validation → beforeLoad → layout
loaders (root→leaf, parallel opt-in) → page load → head collection`.
`beforeLoad` receives `{ ctx, params, search (parsed), rawSearch, signal }`.
Middleware may short-circuit with a `Response`; `redirect()`/`notFound()`/
`badRequest()` from any stage are mapped identically. Loaders receive an
`AbortSignal` from the request.

## Rationale

The two hooks serve different systems (HTTP pipeline vs page-local guard), so
merging them would be wrong; sharing the executor and error contract removes
the inconsistencies without duplicating middleware.

## Consequences

- `beforeLoad` can branch on validated search.
- Middleware redirects work.
- Loaders cancel on disconnect.
- Order is documented and integration-tested.

## Rejected alternatives

Option 1 (current bugs), option 2 (loses page-local typing and duplicates HTTP).

## Migration implications

`beforeLoad` that relied on raw search still receives `rawSearch`. Redirects
from middleware now return 302 instead of 500 (a fix).
