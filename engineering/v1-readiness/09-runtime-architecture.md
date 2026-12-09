# 09 — HTTP runtime architecture: trace of one request

**Spec baseline:** [`docs/framework/11-server.md`](../../docs/framework/11-server.md),
[`ADR-0001`](../../docs/framework/adr/ADR-0001-bunserve-http-runtime.md),
[`ADR-0011`](../../docs/framework/adr/ADR-0011-elysia-http-engine.md)

## Server construction

`createServer()` constructs `new Elysia()` and wraps it in an `AppServer` with
`start/stop/handle/mount` (`http/src/server/server.ts:29-69`). `start()` calls
`elysia.listen(port)` synchronously; `handle()` calls `elysia.handle(request)`;
`stop()` calls `elysia.stop()`. There is no direct `Bun.serve()` in Kwiva —
Elysia owns it (sealed engine, ADR-0011). `instances` is a `WeakMap` from
`AppServer` to Elysia used by boot/mount code (`:69-75`).

`bootApp()` (`server/boot.ts:37-75`) binds route ids, resolves middleware refs,
expands macros, mounts controller routes and WS routes, mounts model auto-routes,
builds the manifest and mounts OpenAPI. It is synchronous and does not listen.

## Route mounting

`mountRoutes()` (`server/mount.ts:78-102`) registers, per route:

1. `detail: routeDetail(route)` — **documentation metadata only**; the code
   comment at `:93-95` states Elysia never validates because the Kwiva pipeline
   is authoritative.
2. `beforeHandle: compileBeforeHandle(route, appCtx, resolvers)` — the full Kwiva
   pre-pass.
3. optional `afterHandle: compileAfterHandle(route)`.
4. `wrapHandler(route, appCtx, resolvers)` — handler pass + validation +
   serialization.

CORS preflight mounts a synthetic OPTIONS route per path (`:52-72`). WS routes
are skipped here and mounted by `websocket/`.

## Per-request execution (as read from source)

```
Request
 → Elysia routing (engine-owned; static-before-dynamic per router-matcher gate)
 → beforeHandle (one closure per route, compiled at boot):
     sourceOf(elysiaCtx)                       // context.ts:252-265
     runWithRequest(source.request, ...)
       resolveBody()                           // JSON parse when body undefined
       contract.prepare?.(rawInputOf(source)) // re-reads headers + cookies
       validateInput(source, route, overrides)
         splitInput(route.input)               // schema introspection EACH request
         parsePart() per declared section      // Standard Schema validate
       buildCtx(...)                           // core.createContext + HTTP extension
         createContext(): new Response(), crypto.randomUUID()  // core/context.ts:99-108
         headersRecord(request.headers)        // full copy
         parseCookies(cookie header)           // parse
         paramsOf(...), ~10 closures, new Set
       stashKwiva(elysiaCtx, kwiva)
       Object.assign(store, app.state), Object.assign(ctx, app.decorate)
       runWithContext(app, ...)
         runMiddleware(): for-await per step, next() → CONTINUE symbol
         resolveBindings()
         contract.authorize / permission check
         runWithAuth(scope, downstream)
           route.beforeHandle hooks
           applyResolvers(): await each resolver per request
 → handler wrapper:
     re-enter runWithAfterResponse / config / request / context scopes
     handler(ctx)
     SSE auto-conversion for async iterables
     contract.transform → output validation → status/serialize
     applyHeaders() → clones Response when headers staged
 → Elysia finalization → Response
```

## Resource and lifecycle analysis

| Concern                      | Current state                                                                                                                                     | Assessment                                                    |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------- |
| Context allocation           | `buildCtx` allocates records, a Set, and ~10 closures; `createContext` allocates an unused `new Response()` and a UUID (`core/context.ts:99-108`) | Measurable allocation hot spot; R-07                          |
| Double/triple header parsing | `headersRecord`/`parseCookies` in `buildCtx`, again in `rawInputOf`, again in `validateInput` for declared sections                               | Easy dedup with a per-request memo; R-07                      |
| Middleware composition       | Sequential `await` loop per request; no precomputed chain, though refs resolve at boot (`boot.ts:47-56`)                                          | Correct ordering/short-circuit; optimization candidate R-06   |
| Precomputed work             | `compileBeforeHandle`/`compileAfterHandle`/`wrapHandler` are per-route closures created at boot — good                                            | Keep; extend to schema parsing and middleware chain           |
| `waitUntil`                  | `pendingByCtx` WeakMap + `drainWaitUntil` (`pipeline/context.ts:344-351`)                                                                         | **`drainWaitUntil` has no runtime caller**; shutdown gap R-04 |
| Error path                   | `onError` maps to Kwiva contract, preserves staged headers (`mount.ts:26-46`)                                                                     | Good; requires `tryGetKwiva` stash to have happened           |
| Streaming                    | SSE via `toSSEResponse`, `stream/` heartbeat/frame; file streaming via native streams                                                             | Good; benchmark `/video` streams 14 MB without buffering      |
| Graceful shutdown            | `appCtx.kernel.dispose()` runs injected disposers in reverse (`kernel.ts:102-106`); `elysia.stop()` via `AppServer.stop()`                        | No coordinated drain of `waitUntil`, jobs, or outbox; R-04    |

## Bun-native usage

- Native `Request`/`Response`, `Headers`, streams, `Bun.file`, `Bun.write`,
  `crypto.randomUUID`, `Bun.Glob` (dev supervisor), `Bun.build` (client bundle).
- `Bun.serve()` is reached through Elysia; Kwiva does not wrap it again.
- Node built-ins are gated (`bun-native.test.ts`) with 11 explicit exceptions,
  including `node:async_hooks` for context propagation — a justified exception
  that should stay documented.

## Runtime recommendations

- R-06 (P1): precompute middleware chains, parsed schema objects and resolver
  lists at boot; keep semantics identical.
- R-07 (P1): remove `new Response()` placeholder, memoize header/cookie parsing,
  reduce closure count in `buildCtx`, avoid Response cloning when possible.
- R-04 (P0): coordinated shutdown that drains `waitUntil`, disposes kernel and
  stops the server.
- R-14 (P2): institutionalize the benchmark harness and add allocation checks.

Measured context: [10-performance-analysis.md](10-performance-analysis.md),
[23-performance-benchmark-plan.md](23-performance-benchmark-plan.md).
