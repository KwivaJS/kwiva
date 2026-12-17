# Runtime analysis (current state)

> Verified 2026-12-15 from source. This document traces what actually executes
> at boot, per HTTP request, and per in-process request. Performance claims are
> deliberately absent: they belong to `06-performance/` after measurement.

## 1. Startup

### 1.1 `createApp` boot phases (`core/src/app/app.ts:144-167`)

| #   | Phase       | Work                                                                                          | Evidence         |
| --- | ----------- | --------------------------------------------------------------------------------------------- | ---------------- |
| 1   | `config`    | Load `src/config` through the config loader.                                                  | `app.ts:151-156` |
| 2   | `assemble`  | Discover modules, merge unit registry, compute provider boundaries.                           | `app.ts:157-162` |
| 3   | `providers` | Resolve the provider graph, create the runtime, register its disposer, compute request roots. | `app.ts:169-188` |
| 4   | `context`   | Build `AppContext` from config, services, and module state/decorate/resolve bags.             | `app.ts:190-207` |
| 5   | extra       | Caller-supplied phases appended after the kernel's own.                                       | `app.ts:165`     |

Phases run through the lifecycle, so each acquired resource is disposed in
reverse order if a later phase throws (`app.ts:78-80,118-121`,
`lifecycle.ts:114-130,185-195`).

### 1.2 Legacy kernel facade (`core/src/app/kernel.ts:63-122`)

`createKernel` boots the app, applies config sections and module configs, merges
caller state/decorate/resolve, instantiates service factories (discovered ones
plus explicit overrides), mounts units, and returns the `Kernel` record.
`dispose()` delegates to `app.close()` and aggregates errors
(`kernel.ts:111-116`).

### 1.3 HTTP server bootstrap (`http/src/server/server.ts`)

- `createServer` creates an `HttpKernel` and an `AppServer` facade
  (`server.ts:117-157`).
- `start()` calls `Bun.serve` once with the kernel fetch handler, WebSocket
  handlers, and the configured limits (`server.ts:85-114,130-135`).
- `bootApp` binds controller route ids, resolves middleware refs, expands
  macros, registers routes on the engine, mounts auto-REST routes, assembles the
  manifest, and mounts OpenAPI (`server/boot.ts:38-81`).

## 2. HTTP request path

### 2.1 Match (`http/src/engine/server.ts:148-206`)

1. Split pathname/search from `request.url` (`server.ts:155`).
2. If WS routes exist and the request is a GET upgrade, match the `WS` method
   and either run the raw entry or dispatch with an upgrade callback
   (`server.ts:158-170`).
3. Static fast path: direct method+path map lookup, no match wrapper, shared
   `EMPTY_PARAMS` (`server.ts:171-178`, `router.ts:188-197,32`).
4. Otherwise radix walk with static > param > wildcard precedence and
   backtracking (`server.ts:179-184`, `router.ts:225-265`).
5. OPTIONS preflight reuses a route pipeline when it carries CORS
   (`server.ts:185-192,112-122`).
6. HEAD falls back to GET and strips the body (`server.ts:193-200,124-132`).
7. Known path but wrong method → 405 with an `Allow` list (`server.ts:201-204`,
   `105-110`).
8. Otherwise the fallback (contract 404) runs (`server.ts:205`).

### 2.2 Dispatch (`http/src/engine/pipeline.ts:304-360`)

- `plain` routes take the compact `dispatchPlain` path (`pipeline.ts:311`,
  `engine/fast-path.ts`).
- Full path:
  1. Parse query; read the body unless WS or bodyless (`pipeline.ts:324-328`).
  2. Validate declared input sections, or build the minimal input record
     (`pipeline.ts:329-335`, `pipeline/input.ts`).
  3. Create `HttpContext`; assign `state`/`decorate` bags
     (`pipeline.ts:336-346`).
  4. Enter ambient scopes: config, request, app context
     (`pipeline.ts:348-352`).
  5. `execute`: middleware chain → model bindings → authorize/permission →
     hooks/resolvers → WS upgrade or handler (`pipeline.ts:261-296`).
  6. Handler result → contract transform → output validation → status →
     staged headers (`pipeline.ts:206-258`).
  7. After-hooks observe the final response, inside the after-response scope
     (`pipeline.ts:251-257`).
  8. Any throw is converted by the single error boundary; a thrown `Response`
     passes through (`pipeline.ts:353-359`).

### 2.3 Middleware (`http/src/engine/chain.ts:20-47`)

One `next` closure is created per request, not per middleware. Middleware run
sequentially; a thenable result is awaited, a `Response` short-circuits, and a
middleware that neither continues nor responds is an internal error naming its
position. Context extension is an `Object.assign` of a partial context.

## 3. In-process request path (`core/src/app/app.ts:209-234`)

`app.request(input, init)`:

1. Require a booted app.
2. Normalize to a Fetch `Request`.
3. Create a provider request scope from the request roots.
4. Run the handler inside the composite `RuntimeScope` (`{ app, request }`).
5. Dispose the scope in `finally`.

This is the path used by tests, SSR, and background work; it does not require the
HTTP server or the HTTP kernel.

## 4. Lifecycle and disposal

- `boot()` runs phases, then `Ready`; failure → `Failed` + disposal
  (`lifecycle.ts:114-130`).
- `close()` is idempotent; re-entrant close from a disposer returns
  `{ state: "Closing" }` instead of deadlocking (`lifecycle.ts:136-150`).
- Resources are a LIFO stack (`app/resources.ts`), and the shutdown report
  aggregates errors instead of throwing (`lifecycle.ts:173-183`).
- Server shutdown drains `waitUntil` work before stopping
  (`server/server.ts:142-145`, `pipeline/context.ts`).

## 5. Where time goes (Analysis, to be measured)

These are hypotheses, not findings:

| Point   | Hypothesis                                              | How to measure                              |
| ------- | ------------------------------------------------------- | ------------------------------------------- |
| Boot    | Dynamic import of every unit dominates large apps.      | Startup profile with 100/500 unit fixtures. |
| Boot    | Provider graph resolution is cheap relative to imports. | Phase timing.                               |
| Request | Body parsing + validation on validated routes.          | Micro-bench per phase.                      |
| Request | `HttpContext` allocation and bag merges.                | Allocation counters.                        |
| Request | Multiple nested ALS entries per request.                | Isolated ALS benchmark.                     |
| Request | Middleware async settling.                              | Chain benchmark with 0/1/5/10 steps.        |
| Match   | Radix backtracking on parameter-heavy paths.            | Router benchmark suite.                     |

## 6. Gaps in this analysis

- Background execution (`events` outbox/consumers, `jobs` worker, `workflows`)
  was not traced yet; it belongs in a follow-up runtime document.
- WebSocket message handling beyond the upgrade path was not traced yet.
- No benchmark was run in this pass; `06-performance/` owns the numbers.
