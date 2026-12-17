# 11 — Framework Integration and Lifecycle

## 1. Request context

`renderRoute(ctx: HttpContext, options)` receives the full `@kwivajs/http`
request context: `request`, `params`, `query`, `body`, `headers`, `cookies`,
`session`, `user`, `can`, `bound`, `ip`, `requestId`, `logger`, `context`
(app kernel with services/config), `store`, plus response helpers.

Propagation:

- `params` are merged from the Elysia match, the owned match and explicit
  overrides (`route.ts:309-311`).
- `session`/`user` are whatever auth middleware put on ctx before the pages
  controller runs.
- `context.services` is the app service bag.
- `scopedRequest` shallow-copies ctx and replaces `header`/`setHeaders` with a
  local stager. Nested objects are shared; the original ctx is not mutated by
  header staging.

Risks:

- The shallow copy means `Object.assign(request, {params})` mutates the copy,
  not the original ctx (good), but a middleware holding the original ctx and
  staging headers later would bypass the local stager.
- `requestId` is generated per request by the HTTP context (from
  `x-request-id` or random) and is available in logs. Good.
- No `AbortSignal` plumbing into loaders or render.
- Locale/tenant are not first-class; they must arrive via session, headers or
  search.

No unsafe global mutable request state was found in the render path.

## 2. HTTP integration

The pages subsystem is a **controller adapter**: `createPagesController`
returns a `defineController` with one handler registered for every page
pattern plus `/*`. Rendering is a response factory inside that handler.

Consequences:

- Pages ride the same pipeline for middleware, error handling and hooks
  (documented and true).
- But the handler bypasses Elysia's route matching semantics for precedence:
  Elysia decides which handler runs, then the owned matcher decides which page.
  A page pattern and an RPC route with the same path collide at registration.
- Response headers are staged twice (HTTP pipeline vs UI scope).
- `wantsJson` duplicates content negotiation that Elysia may also perform.
- The controller registers one route per page (plus wildcard); a large page
  tree produces a large Elysia route table, and matching happens twice.

Cleaner integration: one wildcard route that delegates all page matching to
the owned tree, with an explicit precedence rule (pages never shadow RPC
routes, or vice versa) enforced by the owned matcher. The current per-pattern
registration was added to stop `/:id` RPC routes stealing `/posts`; the correct
fix is a single owned matcher with a documented precedence, not N hints.

## 3. Authentication and authorization

- `createPagesController` does not enforce auth; pages declare `middleware`
  (inline or named refs) or `beforeLoad` checks.
- Server-rendered pages cannot be bypassed by browser navigation: every soft
  visit re-requests the envelope through the same server pipeline.
- Prefetch requests go through the same pipeline with cookies, so
  authorization applies; but they execute loaders before the user commits.
- Serialized session: the full session object is embedded in the document and
  envelope. Browser-visible authorization data is by design ("reads the same
  session/can payload"), but the open-ended Session shape makes leaking secrets
  easy. Recommend a `sessionView` allowlist.
- Redirect after auth failure is the page's responsibility; middleware
  redirect currently 500s (report 04).

## 4. Multi-tenancy

- No tenant primitive exists. Tenant is app-defined (session field, header,
  subdomain, search param).
- Route cache key = user+session only. A tenant switch within a session
  reuses cached envelopes for the same URL → cross-tenant stale data risk.
- Query cache: `scopeRouteCache` analogue? `@kwivajs/client` clears on identity
  switch only; tenant is not considered.
- SSR isolation: per-request render, per-request query client; safe.
- Concurrent requests from different tenants: no shared mutable state in the
  render path; safe.
- Metadata/head: per-request.

Recommendation: add an app-supplied `cacheScope()` hook (returning a string
from ctx) folded into both the route cache identity and the query cache
identity, documented as covering tenant/locale/impersonation.

## 5. CLI integration

- `kwiva dev` / `kwiva build`: regenerate `route-tree.gen.ts` and
  `routes.gen.ts`, emit the entry, bundle, serve.
- Watch: UI file changes rebuild the client and full-reload over SSE.
- Incremental rebuilds: none (full `assembleApp` twice + full bundle).
- Diagnostics: build errors surface from Bun.build logs; route duplicate
  errors throw during codegen.
- Generated file cleanup: `src/.kwiva` is gitignored and cleaned by
  `scripts/clean.ts`.
- Determinism: sorted emission.
- Duplicated functionality: page enumeration in core discovery, CLI codegen
  (twice), and the entry scan.

## 6. Lifecycle in the todo example (verified)

`createTodoServer` assembles the app, mounts services, builds pages from the
registry, discovers layouts, appends `PagesController` to the controller list,
boots the HTTP server, then installs auth. Pages therefore see auth state only
if auth middleware runs before the pages controller in the pipeline (it is
installed after, but middleware registration is independent of boot order;
verified by the example's login/account pages rendering sessions).

## 7. Findings

High: page-vs-RPC precedence, duplicate header staging, tenant cache scope,
session serialization.
Medium: no abort signal, no tenant primitive, CLI re-enumeration.
Low: no locale primitive.
