---
title: ADR-0147 — Route rules and the HTTP response cache
status: Accepted
date: 2026-12-16
scope: @kwivajs/http
---

# ADR-0147 — Route rules and the HTTP response cache

## Context

The W7 server-framework parity work adds two things Nitro, H3 and Hono all
provide and Kwiva lacked:

- **Route rules** — declarative per-route HTTP behavior (`headers`,
  `redirect`, `proxy`, `cors`, `cache`, `swr`, `prerender`) expressed as
  config patterns instead of handler code.
- **An HTTP response cache** with real conditional-request semantics
  (ETag/304, `Cache-Control`, `Vary`, `X-Cache`, stale-while-revalidate and
  in-flight deduplication).

`@kwivajs/http` already owns the request pipeline, and `@kwivajs/core` already
owns the Keyv-backed cache facade (ADR-0019). This ADR fixes the rule model,
precedence and cache behavior so the two are not re-litigated per feature.

## Decision

### D1 — A closed rule set

`RouteRule` is exactly:

```ts
{
  headers?: Record<string, string>;
  redirect?: string | { to: string; status?: number };
  proxy?: string;
  cors?: boolean | CorsOptions;
  cache?: CacheRule | number | false;
  swr?: number | { maxAge: number; staleMaxAge?: number };
  prerender?: boolean;
  isr?: number;
  static?: boolean;
}
```

Unknown keys are data-only: they merge and are readable but have no runtime
handler. Third-party rule handlers are not supported; adding a rule is a
framework change with tests, not a plugin extension.

### D2 — Precedence is specificity, then method, then the route

Lowest to highest:

1. matching config rules, least specific to most specific;
2. method-scoped config rules (`"GET /api/**"` layers over `/api/**`);
3. inline route options (`headers`, `cache`, `proxy`, `cors`, `redirect`);
4. `false` at any layer removes the inherited key instead of overriding it.

The merged result is read-only for the request and available to handlers
through the route-rule accessor. Config lives in `src/config/routes.ts` (the
file name is the section key, ADR-0013); inline options live on
`defineRoute`/`defineController`.

### D3 — One execution order

Rules run before middleware and the handler, in this order:

```
cors → headers → redirect → proxy → cache → handler
```

The order is part of the contract: CORS headers must be present on a
short-circuit, redirects and proxies must not populate the cache, and the
cache must wrap only the final handler.

### D4 — The cache facade is the only cache store

The HTTP cache uses `getCache()` (ADR-0019) with:

- key = method + path + allow-listed query/varies (credentials are hashed,
  never stored raw);
- tags: a route tag plus user tags, so `invalidateTags()` purges HTTP entries
  and app entries together;
- tenant scoping from the ambient tenant, exactly like other cache keys;
- weak ETag from the response body, `If-None-Match` handled with `fresh`;
- `Cache-Control`, `Vary` and `X-Cache` headers; `Age` where a max age exists;
- SWR refreshes through `ctx.waitUntil`, so the response is not delayed;
- one in-flight resolution per key.

### D5 — Privacy is fail-closed

Requests carrying `Authorization` or a session `Cookie` are never cached
unless the rule explicitly sets `allowAuthorization` / `allowCookies`.
Responses that set cookies are never cached, even when a rule matches. SSE
and other streaming responses are never cached.

### D6 — Invalidation is explicit and tag-based

There is no TTL-only invalidation model. `invalidateRoute(path)` and
`invalidateTags([...])` are the supported paths; a model write may purge its
own tags through the same facade.

### D7 — Shorthands normalize once

The documented shorthands are accepted and normalized exactly once before
merging:

- `cache: n` → `{ maxAge: n }`;
- `isr: n` → `{ maxAge: n, swr: true }`;
- `static: true` → `prerender: true` plus a one-year `maxAge`.

Object rules win over shorthands at the same layer; `false` resets. Invalid
values (negative, NaN, wrong type) are ignored deterministically and covered
by tests.

## Consequences

- Route behavior is inspectable in one place and can be overridden per route
  without editing handlers.
- The cache inherits tenant isolation, tags and the driver matrix from the
  existing facade; no second cache exists.
- The rule set is intentionally small. Adding `isr`/`static` semantics beyond
  the shorthands, or third-party handlers, requires a new ADR.
- Platform-level emission (Vercel `_headers`/`_redirects`, Cloudflare rules)
  belongs to the cloud packages, which consume the compiled rules rather than
  re-parsing config.

## Related

- ADR-0011 (HTTP engine), ADR-0019 (cache/KV facade), ADR-0145 (request
  safety middleware), `docs/framework/11-server.md#caching`,
  `docs/plans/framework-parity-adaptation.md` (PAR-041/042).
