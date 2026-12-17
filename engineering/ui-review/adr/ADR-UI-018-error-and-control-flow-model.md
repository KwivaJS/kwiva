# ADR-UI-018 — Error and control-flow model

Status: Accepted

## Context

`PageRedirect`, `PageNotFound`, `PageBadRequest` are thrown by `redirect()`,
`notFound()`, `badRequest()`. Only `loadRoute` catches them; middleware throws
escape as 500. Envelopes carry no error message; the client boundary receives
`undefined`. Server render errors can be masked by a fallback with status 200.
Streaming errors after the shell are swallowed.

## Problem

One error taxonomy that is identical on the server, over the wire, and in the
browser.

## Constraints

Errors must not leak secrets; control flow must not be swallowed by app
`catch`; React boundaries must compose; status must be correct before the shell.

## Considered options

1. Keep exceptions and map them ad hoc.
2. Exceptions as control flow + a `RouteResult` union at every boundary +
   structured error transport + one mapping table.
3. `Result` types everywhere (no exceptions).

## Decision

Option 2. Control-flow errors are branded (`Symbol.for("kwiva.control")`) so a
generic catch can re-throw them. The executor converts any outcome to
`RouteResult` (`ok | redirect | not-found | bad-request | error`). One mapping
table produces HTTP status, envelope payload (`error: {name, message, fields}`)
and boundary kind. The client renders the nearest boundary with the real error.
Server render errors are never converted to 200; post-shell streaming errors
use React's retry + `ErrorBoundary` and are logged.

## Rationale

The union forces every consumer to handle every case; branding prevents
accidental swallowing; structured transport fixes the client's `undefined`.

## Consequences

- Middleware, loader, layout and `beforeLoad` share one contract.
- Error messages are transported (sanitized: no stack, no cause by default).
- One 404 representation per context.

## Rejected alternatives

1 (current defects), 3 (large API churn, ergonomics loss).

## Migration implications

`PageRedirect` etc. keep their names; envelopes gain additive `error` fields.
