# Error architecture

> One error contract from the database to the client. Current state: a centralized
> error map exists in `@kwivajs/http` and `@kwivajs/core`, but each subsystem still
> has its own failure shapes.

## 1. Principles

1. One wire shape for every error, from every layer.
2. Stable machine-readable codes; messages are human-facing and may change.
3. Never lose the cause: wrap, don't replace.
4. Internal details (SQL, stack traces, file paths) are logged, never sent.
5. Errors are values at boundaries and exceptions inside handlers.
6. Every error carries a request id when one exists.
7. A thrown `Response` is an intentional result, not an error.

## 2. Contract

```ts
interface ErrorBody {
  error: {
    code: ErrorCode;
    message: string;
    requestId?: string;
    fields?: Record<string, string[]>; // validation only
    details?: Record<string, unknown>; // safe, opt-in
  };
}
```

## 3. Taxonomy

| Category      | Examples                                    | Codes                                                                        | HTTP           |
| ------------- | ------------------------------------------- | ---------------------------------------------------------------------------- | -------------- |
| Request       | malformed body, bad content type, too large | `BAD_REQUEST`, `INVALID_JSON`, `PAYLOAD_TOO_LARGE`, `UNSUPPORTED_MEDIA_TYPE` | 400/413/415    |
| Validation    | schema failure                              | `VALIDATION` (+ fields)                                                      | 422            |
| Routing       | no route, wrong method                      | `NOT_FOUND`, `METHOD_NOT_ALLOWED`                                            | 404/405        |
| Authn         | no session, bad token                       | `UNAUTHORIZED`                                                               | 401            |
| Authz         | permission denied                           | `FORBIDDEN`                                                                  | 403            |
| Conflict      | unique violation, stale update              | `CONFLICT`                                                                   | 409            |
| Throttling    | rate limit                                  | `RATE_LIMITED` (+ retry-after)                                               | 429            |
| Domain        | app-declared                                | app codes                                                                    | app-declared   |
| Data          | driver error, constraint, connection        | `DATABASE`, `UNAVAILABLE`                                                    | 500/503        |
| Serialization | output schema mismatch                      | `SERIALIZATION`                                                              | 500            |
| Configuration | invalid config, missing env                 | `CONFIG`                                                                     | boot (no HTTP) |
| Lifecycle     | boot/shutdown failure                       | `BOOT_FAILED`, `SHUTDOWN_FAILED`                                             | boot           |
| Framework     | bug, invariant violation                    | `INTERNAL`                                                                   | 500            |
| Upstream      | mail, storage, external API                 | `UPSTREAM`                                                                   | 502/503        |

## 4. Implementation

```ts
class KwivaError extends Error {
  constructor(readonly code: ErrorCode, message: string, options?: {
    fields?: Record<string, string[]>;
    cause?: unknown;
    details?: Record<string, unknown>;
    status?: number; // override only for domain codes
  });
}
```

- `normalizeError(unknown): KwivaError` at every boundary (HTTP, job, CLI,
  event listener): preserves `cause`, maps driver errors (PG `23505` → CONFLICT,
  `23503` → CONFLICT, connection errors → UNAVAILABLE), maps `Response` throws
  separately.
- `statusFor(code)` is one table. Domain codes register a status at boot.
- `toErrorResponse(error, { requestId, dev })` renders the body; in dev it adds
  `cause` and `stack` (never in production).
- `onError` hooks run before the final renderer and may replace the error or
  return a Response.

## 5. Where errors are handled

| Boundary          | Handler                                          |
| ----------------- | ------------------------------------------------ |
| HTTP request      | server error boundary → onError hooks → contract |
| WebSocket message | connection boundary → close code + log           |
| Job execution     | worker → retry policy → failed registry          |
| Event listener    | bus → retry/dead-letter                          |
| CLI command       | CLI runner → framed message + exit code          |
| Boot              | kernel → aggregated report + dispose             |
| DB call           | data layer maps driver errors                    |

## 6. Validation errors

`VALIDATION` with `fields: { "body.email": ["Invalid email"] }`. The same shape is
used by REST auto-routes, MCP tools and client form errors. Field keys are dotted
paths rooted at the section.

## 7. Logging

- 4xx: log at info/debug with route and request id (no stack).
- 5xx: log at error with stack and cause.
- Boot failures: report every collected issue, not just the first.

## 8. Client propagation

`@kwivajs/client` maps the body to a typed `ClientError { status, code, message, fields, requestId }`, preserving the contract. Forms bind `fields` directly.

## 9. Anti-patterns rejected

- Different JSON shapes per subsystem.
- Throwing strings or plain objects.
- Including SQL or stack traces in responses.
- Swallowing errors (`void promise` without logging).
- Re-wrapping without `cause`.
- Using HTTP status as the only error identity.

## 10. Open questions

- **Q-E1.** Are domain error codes namespaced (`billing.invoice_locked`) or flat with a registry? Recommend namespaced.
- **Q-E2.** Should `details` exist at all, or only `fields`? Recommend a narrow allowlist.
