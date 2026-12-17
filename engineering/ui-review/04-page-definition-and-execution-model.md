# 04 — Page Definition and Execution Model

## 1. Page definition API (verified)

`definePage` (`pages/define-page.ts`) has two forms:

```ts
definePage({
  load,
  render,
  head,
  middleware,
  validateSearch,
  beforeLoad,
  errorComponent,
  pendingComponent,
  notFoundComponent,
  loaderDeps,
  pendingMs,
  staleTime,
  gcTime,
  preload,
  meta,
});
definePage(path, options); // additive/out-of-tree; explicit path wins
```

The returned `Page` is a frozen plain object (`Object.freeze`,
`define-page.ts:160-178`). Identity is the object reference; const name is the
unit identity for discovery. `render` is required; everything else is optional.

Assessment:

- The object is static configuration, which makes it tree-shakeable and
  inspectable by codegen. Good.
- The generic parameters `TProps`/`TSearch` are only present at the authoring
  site; discovery erases them to `Page<Record<string, unknown>>`
  (`DiscoveredPage`). Type information is therefore not carried into the
  runtime or the generated register.
- The overload with an explicit path is documented as an override for
  discovered pages too ("explicit wins"), which can silently detach a page from
  its filesystem-derived layout scope.

## 2. Loader execution

- Runs on the server for both document and JSON requests (`render/route.ts:133`).
- Runs **only** on the server; browser visits fetch the envelope
  (`navigation/visit.ts`). This is a coherent choice: loaders can use
  server-only services and secrets.
- Context: the full `HttpContext` (params, session, services, request) plus
  optional `layoutData`. There is no abort signal, no explicit per-loader
  context object, and no typed search on the context type (search is assigned
  dynamically after `beforeLoad`).
- Serialization: loader output goes through `devalue` in the seed and JSON in
  the envelope. Functions, symbols and class instances fail at serialization
  time (devalue throws) with no pre-flight validation.
- Errors: only control-flow errors are mapped (`PageRedirect`,
  `PageNotFound`, `PageBadRequest`); anything else propagates to a 500. Error
  messages are not transported to the client.
- Caching: client-side URL cache with `staleTime`/`gcTime` hints from the page;
  server-side per-request wrapping. No server-side shared cache of envelopes.
- Concurrency: one loader per page per request; layout loaders run in parallel
  (`Promise.all`), page loader after them.
- Stale results: the client sequence guard prevents an older visit from
  committing (`visit.ts:218`).
- Abort: the browser aborts the envelope fetch, but the server render is not
  aborted when the client disconnects (`ctx.request.signal` is never read in
  the render pipeline).

## 3. Middleware vs beforeLoad

| Property                  | Page middleware                           | beforeLoad                          |
| ------------------------- | ----------------------------------------- | ----------------------------------- |
| Where                     | server                                    | server                              |
| When                      | before search validation                  | before search validation            |
| Input                     | `HttpContext`                             | `PageLoadContext`                   |
| Can mutate ctx            | yes (`Object.assign` of the extended ctx) | yes (ctx object)                    |
| Inherited from layouts    | no                                        | no                                  |
| Can short-circuit         | returns `Response`                        | only by throwing                    |
| Control flow              | not caught → 500                          | caught by `loadRoute` → 302/404/400 |
| Runs on client navigation | no (server envelope)                      | no (server envelope)                |
| Cancellable               | no                                        | no                                  |
| Can run twice             | no (once per request)                     | no                                  |
| Concurrency               | sequential                                | after middleware                    |

Verified inconsistencies:

1. `beforeLoad` cannot read validated search: `parseSearch` runs after it
   (`render/route.ts:123-128`).
2. `redirect()`/`notFound()` from middleware escape the pipeline (no catch in
   `runMiddleware` or `renderRoute`) → 500, despite `define-page.ts:218-220`
   documenting middleware redirects.
3. Middleware and `beforeLoad` overlap in purpose (auth/policy) with different
   failure semantics.
4. Layout modules cannot declare middleware; only pages can.

Recommendation: one ordered pipeline (`middleware → beforeLoad → search →
layout loaders → page load`) inside one try/catch, with `beforeLoad` receiving
`{ params, search (raw and parsed), ctx, signal }`. Keep both hooks because
middleware composes with the HTTP system and `beforeLoad` is the page-local
typed hook, but make them stages of the same executor with identical
control-flow handling. Avoid duplicating `@kwivajs/http`'s global middleware.

## 4. Search validation

- Schema: Standard Schema (valibot/zod/anything implementing `~standard`).
- Timing: after `beforeLoad`, before layout/page loaders.
- Defaults: whatever the schema returns; no URL normalization or
  serialization back to the URL.
- Invalid search: `PageBadRequest("Invalid search parameters")` → status 400
  envelope with `boundary: "error"` but no message and no field errors; the
  document path renders the page with empty props and status 400 (no error page).
- Client: `useSearch` re-parses the already-validated search with the same
  schema; on invalid input it silently returns raw values (`hooks.ts:110,115`).
- Type inference: `Tsearch` at the authoring site only; not propagated to
  `RegisteredPages`.
- Server/client consistency: the server validates once; the client re-validates
  for hooks with a different failure behavior.

## 5. Control-flow primitives

```ts
class PageRedirect extends Error { path; status = 302 }
class PageNotFound extends Error
class PageBadRequest extends Error { fields? }
redirect(path, status?) / notFound(message?) / badRequest(message?, fields?) : never
```

- Identity: `instanceof` checks, so cross-realm or duplicated copies of the
  package would not match. Acceptable in a single-bundle framework.
- HTTP mapping: document path emits a real redirect/404/400; JSON path emits an
  envelope. 400 has no body detail.
- Client: 302 envelopes are followed (max 5, replace history); 404/400/500
  render local boundaries.
- Redirect status: caller-controlled (301/302/303/307/308 accepted as
  `RouteEnvelopeV2["status"]` cast; only 302 is in the union, so other statuses
  are type-unsafe at the envelope boundary).
- Relative vs absolute: `Location` is emitted verbatim server-side; the client
  resolves relative and forces same-origin. No helper for external redirects
  and no origin policy.
- Redirect loops: capped at 5 client-side; server-side no loop protection
  (each redirect is a new request, as usual).
- Leakage: control-flow errors are ordinary Errors that can be caught by
  application code; nothing marks them as transport-level. A user `catch`
  around a loader could swallow them.

## 6. Findings

- **High:** middleware control flow → 500.
- **High:** `beforeLoad` before search; no search in its context.
- **High:** 400/500 error identity is not transported to the client.
- **Medium:** `parseSearch` converts every schema error into 400, including
  programming errors.
- **Medium:** server-side render errors can be masked by `renderPageElement`.
- **Medium:** `redirect()` has no origin policy; server and client differ.
- **Medium:** `TProps`/`TSearch` do not flow to codegen or navigation.
- **Low:** `preload` option is dead (never read).
