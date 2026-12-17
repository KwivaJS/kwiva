---
title: ADR-0145 — HTTP request safety: versioning, signed requests, idempotency, webhooks, raw body and maintenance
status: Accepted
date: 2026-12-16
scope: @kwivajs/http, @kwivajs/cli
---

# ADR-0145 — HTTP request safety

## Context

Framework parity wave W4 adds five request-safety capabilities to
`@kwivajs/http`: API versioning, signed routes, idempotent requests, webhook
verification with raw-body access, and maintenance mode with CLI controls.
They share three constraints:

- **No new engines or package edges.** HMAC and hashing use Web Crypto;
  storage uses the existing `cache`/`kv` facades (ADR-0019); the CLI and
  `@kwivajs/http` already depend on each other through the app graph.
- **Middleware is a pre-pass.** `next()` continues the chain and returns a
  sentinel, so a middleware cannot observe the handler's response. Anything
  that must persist a response needs a post-pass hook.
- **The wire bytes matter.** Webhook signatures cover exactly what the sender
  transmitted, but the pipeline parses the body before middleware runs.

This ADR records the decisions for the cluster; implementation lives in
`packages/http/src/middleware/` (`api-version.ts`, `signed.ts`,
`idempotency.ts`, `webhook.ts`, `raw-body.ts`, `maintenance.ts`) and
`packages/cli/src/commands/maintenance.ts`.

## Decision

### D1 — Versioning precedence is path > Accept > header > default

`apiVersioning({ versions, defaultVersion, pathPrefix })` resolves exactly one
version per request:

1. URL path prefix: `/api/v2/...` (segment after `pathPrefix`, default `/api`).
2. Accept media type: `application/vnd.kwiva.v2+json` (prefix/suffix
   configurable).
3. `X-API-Version` header (name configurable).
4. `defaultVersion`.

Versions are normalized without a leading `v`. An **explicit** version that is
not in the registry is `KwivaError("BAD_REQUEST")` with `{ version, available }`
fields — never a silent fallback to the default. The resolved value is
`ctx.apiVersion` (read via `apiVersion(ctx)`) and echoes as `X-API-Version`.
Registry entries shaped `{ deprecated, sunset, message }` stage `Deprecation:
true`, `Sunset` and `Warning: 299` headers on every response of that version.

`versionedGroup(api, "2", setup)` is sugar over the existing controller
`group()`: it mounts `v<version>` (plus an optional name prefix and extra
middleware), so controller and module prefixes keep composing outside it.
Client route-tree typing is not changed by this ADR.

### D2 — Signed requests cover method, path, expiry and selected params

The canonical payload is:

```text
<METHOD>\n<PATH>\n<EXPIRES>\n<sorted key=value&… params>
```

Signed with HMAC-SHA256 and the secret supplied as an option (apps resolve an
env ref and pass the value; the framework never reads a global key).

- `signedUrl(route, params, { secret, expires, absolute?, method?, params? })`
  fills `:param` segments, appends leftovers as query params, and returns
  `?expires=<unix>&signature=<hex>`. `expires` is a lifetime in seconds unless
  `absolute` says it is a unix timestamp.
- `signed({ secret, params?, tolerance?, header? })` verifies the query form or
  the header form `x-kwiva-signature: expires=<unix>&signature=<hex>`.
  Verification canonicalizes params (order-independent), rejects expiry
  (plus optional tolerance), and compares in constant time. All failures are
  one `FORBIDDEN` response so tamper and expiry are indistinguishable.
- `hasValidSignature(ctx, options)` is the non-throwing form, reused by
  maintenance mode. `signedRequest(ctx)` reports a verified request.

### D3 — Idempotency-Key records are actor-scoped and lock-owned

`idempotency({ ttl?, lockTtl?, waitMs?, header?, methods?, cache?, scope? })`
stores one record per `actor + method + route + key`:

```ts
{
  state: ("pending" | "complete",
    status,
    headers,
    body,
    fingerprint,
    expiresAt);
}
```

- The fingerprint defaults to SHA-256 of `method + path + canonical body`.
  A matching complete record replays the stored response (with
  `Idempotency-Replayed: true`); a different fingerprint is **422**
  (`VALIDATION`); a pending record is **409**.
- In-flight ownership is `cache.lock(key)` (ADR-0019): the winner writes the
  pending record, the loser either waits (`waitMs`) and replays or gets 409.
  A driver without atomic primitives raises `CAPABILITY` instead of pretending
  to lock.
- The response is persisted by a middleware-carried **after hook** (D6), not
  by the pre-pass. Default TTL is 24 h; the pending record uses the lock TTL so
  a crashed request self-heals.
- Only replayable responses are stored: no streams (`text/event-stream`), no
  `Set-Cookie`, no 5xx. A storage failure after a successful handler is logged,
  the pending record is dropped, and the response is not turned into a 500.
- Jobs already dedupe through `defineJob({ unique })`; this ADR adds no jobs
  API.

### D4 — Webhooks sign `<timestamp>.<body>`; raw body is opt-in and cloned once

Outbound `webhook(url, payload, { secret, event, id?, timestamp?, dispatcher? })`
POSTs JSON with:

```text
x-kwiva-signature: sha256=<hex HMAC-SHA256(secret, "<timestamp>.<body>")>
x-kwiva-timestamp: <unix seconds>
x-kwiva-event: <event>
x-kwiva-id: <delivery id>
```

`dispatcher(request)` is the retry/queue seam: `@kwivajs/http` takes a function
instead of adding a `@kwivajs/jobs` dependency. The default dispatcher is `fetch`.

Inbound `verifyWebhook(ctx, { secret, tolerance?, now? })` (or the pure
`verifyWebhookBytes(body, headers, options)`) recomputes the signature over the
**raw wire bytes**, requires the timestamp within `tolerance` (default 300 s,
both directions), and compares in constant time.

Raw body: `rawBody({ maxBytes? })` is an opt-in route middleware. At compile
time its marker reaches the engine, which calls `request.clone().arrayBuffer()`
**before** `readBody`/validation, stores the bytes on `ctx.rawBody`, and leaves
the original request for parsing. Routes without the marker are unchanged and
the stream is never read twice. The default cap is 1 MiB (413 over it;
Content-Length is checked first, the byte length after buffering).

### D5 — Maintenance mode is a shared flag with an explicit bypass matrix

The state is `{ enabled, message?, retryAfter?, allow?, updatedAt? }` behind a
`MaintenanceStore` seam (`cacheMaintenanceStore`, `kvMaintenanceStore`,
`fileMaintenanceStore`). `resolveMaintenanceStore(config)` picks a non-memory
cache, then a non-memory KV, then `.kwiva/maintenance.json` — memory drivers
are process-local and cannot carry a flag from the CLI to a running server.

When enabled, `maintenance()` answers **503** with `Retry-After` (state, option,
or 3600) and `Cache-Control: no-store`; the body is JSON
`{ maintenance, message, retryAfter }` or an HTML page when Accept prefers
`text/html` (custom `render` allowed). Bypass, in order: health probe paths,
the Panel path, configured IPs/CIDRs (ipaddr.js), a custom `isInternal`
predicate, a valid internal signature (`internalSecret`), and any request a
`signed()` middleware already verified. The middleware runs in the pre-pass, so
it answers after input validation for routes that declare schemas.

CLI: `kwiva down [--message] [--retry] [--allow=*]`, `kwiva up`, and
`kwiva maintenance:status [--json]`, all using the same store resolution.

### D6 — Middleware may carry compile-time markers and one after hook

`Middleware` gains two optional, additive fields:

```ts
after?: (ctx: HttpContext) => unknown;   // appended to the route's after hooks
rawBody?: { maxBytes?: number };         // engine captures wire bytes once
```

`compileRoute` folds them into the compiled route: `after` joins the existing
`afterHandle` list (which already runs after `ctx.response` is assigned), and
the raw-body marker becomes a boolean + cap checked in dispatch. This keeps the
pre-pass contract intact, requires no per-request work on routes that do not
use the features, and adds no new public pipeline phase.

## Rationale

- **One precedence rule** for versioning avoids the ambiguity of a header and a
  path disagreeing; failing unknown explicit versions prevents accidentally
  serving v9 clients from v1 handlers.
- **The same canonical payload** for signed URLs and internal maintenance
  calls means one verifier, one set of tests, no drift.
- **Locks instead of read-then-write** make concurrent duplicates safe even on
  a shared store; the pending record doubles as the 409 signal.
- **Raw bytes before validation** is the only way inbound webhook verification
  can match what the sender signed without re-reading the stream.
- **A file fallback** is what makes `kwiva down` work in the default
  single-process/deploy-without-redis setup; choosing the store in one exported
  function keeps CLI and server in agreement.

## Consequences

- Routes using `idempotency()` or `rawBody()` compile slightly differently
  (an extra after hook / capture flag); ordinary routes are unchanged.
- Idempotency and distributed maintenance flags need a store with atomic
  primitives; memory is correct per process, the file fallback covers the
  single-host default.
- The raw-body cap is best-effort when no Content-Length is sent: the body is
  buffered, then rejected if over the limit.
- Public barrel additions must be recorded in the barrel-surface snapshot by
  the release step (the snapshot is orchestrator-owned).
- No new package edges: HMAC/SHA-256 are Web Crypto, storage is
  `@kwivajs/core`, and the CLI consumes `@kwivajs/http` as before.

**Related**: ADR-0009 (engine seals), ADR-0019 (cache/KV and locks), ADR-0025
(numbering), ADR-0133/ADR-0135 (CLI shell and command bus), ADR-0139 (public
API standard).
