# Runtime analysis (current state)

> What actually happens at import time, boot time, request time and shutdown.
> Evidence from the working tree; measured numbers are in `06-performance/`.

## 1. Runtime foundation (Verified)

`@kwivajs/http` never calls `Bun.serve` itself. It instantiates Elysia
(`http/src/server/server.ts:35-37`) and calls `elysia.listen({ port, ...limits })`
(`server.ts:48-51`). Bun server limits are resolved from `server` config
(`server/options.ts:10-21,74-84`). `handle(request)` exposes the in-process entry
(`server.ts:72-74`).

Bun-specific integration exists in two places: `server.requestIP` for the client
address (used only when `trustProxy` is false and the server object is passed) and
`server.upgrade` for WebSockets, patched because Elysia RC passes a plain object
where Bun 1.4 requires `Headers` (`server.ts:86-120`).

## 2. Per-request timeline (HTTP)

For every request, in order:

1. **Elysia routing** (engine-owned, compiled).
2. **Elysia body parsing** for methods with bodies.
3. **Kwiva `beforeHandle`** (`pipeline/before-handle.ts:172-213`):
   `sourceOf` normalizes the Elysia context (allocates a record,
   `pipeline/context.ts:260-277`);
   body is resolved if not parsed (`input.ts:107-119`);
   contract `prepare` runs and merges overrides (`before-handle.ts:176-180`);
   `validateInput` runs the pre-split section schemas (`input.ts:29-79`);
   `buildCtx` constructs the context (`context.ts:280-358`);
   the context is stashed on the Elysia context under a symbol (`before-handle.ts:198`);
   app state/decorate are copied (`199-202`);
   the rest is wrapped in `runWithContext` and
   `provideConfig(... runWithRequest(...))` (`203-212`).
4. **Pipeline steps** (`before-handle.ts:113-163`): middleware pre-pass, model
   binding, contract `authorize`, route permission, route before-hooks, resolvers.
5. **Handler wrapper** (`before-handle.ts:216-285`): auth scope re-entry, contract
   transform, output validation, response construction.
6. **Elysia `afterHandle`** → Kwiva after-hooks (`pipeline/after-handle.ts:7-16`).
7. **Elysia `onError`** if anything threw (`server/mount.ts:27-49`).

### Allocation observations (Verified)

- `buildCtx` spreads core's `base`, which evaluates the lazy `response` getter and
  allocates a `Response` per request even when unused
  (`context.ts:292-293`; `core/src/context/context.ts:127-129`).
- It allocates a `Set` for `waitUntil`, copies params, and creates about 17 helper
  closures per request (`context.ts:287-355`).
- `runMiddleware` allocates a `next` closure per middleware per request
  (`before-handle.ts:80-88`).
- `sourceOf` and `definedOverrides` allocate per request
  (`context.ts:247-277`).
- The per-request `waitUntil` set plus a global set and `.finally` closures
  (`context.ts:341-354,383-385`).
- Headers and cookies are parsed once per request and cached in WeakMaps
  (`context.ts:165-191`).

## 3. Middleware runtime (Verified)

The middleware model is a **flat pre-pass**, not an onion: `next()` marks
`continued` and merges an optional context extension; it does not invoke the
downstream chain (`before-handle.ts:41,76-98`). Post-`next()` code therefore runs
before the next middleware. The documented policy is that post-pass behavior belongs
in `afterHandle` (`middleware/define-middleware.ts:5-6`).

A middleware that neither calls `next()` nor returns a response throws `INTERNAL`
(`before-handle.ts:90-95`). There is no global middleware registration and no error
middleware in the HTTP layer (`server/mount.ts:26-53`).

## 4. Response shaping (Verified)

`wrapHandler`:

- `Response` → staged headers applied, returned (`before-handle.ts:235`).
- Async iterable → always SSE (`236-247`).
- Otherwise contract transform (`248-252`), output validation (`253-259`),
  contract status → JSON (`260-269`), staged headers → JSON (`270-274`),
  else return the plain value and let Elysia serialize (`275`).

Staged headers live in a `WeakMap<object, Map<string, string[]>>`
(`pipeline/headers.ts:4-16`); `set-cookie`/`vary` accumulate, others replace,
and `applyHeaders` clones immutable responses (`32-59`).

## 5. Error path (Verified)

Global `onError` (`server/mount.ts:27-49`): a thrown `Response` passes through;
Elysia 404s become the Kwiva `NOT_FOUND` envelope; everything else goes through
`toErrorResponse` (`pipeline/error-map.ts:9-54`); staged headers are re-applied.
`onStop` is empty (`mount.ts:50-52`).

## 6. WebSocket runtime (Verified)

Mounting: Elysia's `ws` plugin is installed once, then one `.ws()` per route
(`websocket/websocket.ts:20-47`). The upgrade runs a separate `beforeHandle`
pipeline (`upgrade.ts:151-177`) that validates the handshake, builds a context,
and carries it to `open` through a `WeakMap<Request, HttpContext>`
(`upgrade.ts:44-45,147`).

Per connection: an unbounded `AsyncQueue` inbox, presence/channel handles, and a
driver that runs the user's async generator, sending yielded values as JSON
(`connection.ts:107-159`). Missing from this path compared with HTTP: contract
`prepare`, route-model binding, `authorize`, route permissions, and any per-message
validation (`connection.ts:219-224`).

## 7. Streaming (Verified)

`stream()` builds a `ReadableStream` and returns an SSE Response with id frames,
heartbeat (default 15s), cleanup on cancel, and `Last-Event-ID` exposure
(`stream/controller.ts:34-97`; `pipeline/context.ts:335-340`). There is no replay
logic. `toSSEResponse` converts any async iterable (`stream/sse.ts:7-43`).

## 8. Database runtime (Verified)

- `createKysely(config)` selects a Bun.SQL dialect for `postgres` or PGlite otherwise
  (`data/src/dialect/kysely.ts:42-52`).
- Ambient Kysely + config live in module scope; `getKysely` prefers
  `currentContext()?.database` then the ambient handle (`kysely.ts:88-131`).
- PGlite keeps a module-global `ambient` pointer that is never cleared on close
  (`dialect/pglite.ts:17-18,41-83`; `kysely.ts:124-131`).
- Transactions: nested calls become savepoints; an existing core transaction scope
  is joined; a root transaction runs inside `runInTransaction` so commit/rollback
  callbacks flush (`runtime/transaction.ts:30-142`).
- Every `save()` opens a real root transaction, including single-statement inserts
  (`model/instance/persist.ts:26-32`).

## 9. Resource and concurrency observations (Verified/Analysis)

| Resource           | Finding                                                                                   |
| ------------------ | ----------------------------------------------------------------------------------------- |
| `waitUntil`        | Per-request set + global set; drained on shutdown. Unbounded if handlers enqueue forever. |
| Rate-limit buckets | Process-global unbounded `Map`, no eviction (`http/src/middleware/rate-limit.ts:26-42`).  |
| WS inbox           | Explicitly unbounded (`websocket/queue.ts:1-7`).                                          |
| Presence rooms     | Empty room maps never deleted (`websocket/presence.ts:63-70,96-102`).                     |
| Cache tag index    | Unlocked read-modify-write; stale ids never pruned (`core/src/cache/cache.ts:273-295`).   |
| Keyv init          | A failed init promise is cached forever (`core/src/store/keyv-adapter.ts:33-45,101-104`). |
| PGlite ambient     | May report a destroyed instance (`dialect/pglite.ts:41-64`).                              |
| Shutdown           | Kernel `dispose` aborts on first failing disposer (`kernel.ts:121-125`).                  |

## 10. Time model (Verified)

| Time           | Work                                                                              |
| -------------- | --------------------------------------------------------------------------------- |
| Import         | Every discovered unit file is imported at boot; engines load with their package.  |
| Definition     | `defineX` calls build plain records.                                              |
| Kernel init    | Config load, module discovery, context bags, service instantiation, `mountUnits`. |
| Server startup | Elysia listen; route mounting is done in `bootApp` before `start`.                |
| Request        | Routing, parsing, Kwiva pipeline, handler, shaping.                               |
| Shutdown       | `drainAllWaitUntil` then `elysia.stop`; kernel disposers are host-owned.          |

## 11. Assessment

The request path is functionally rich but structurally expensive: a second full
pipeline runs inside the first engine's hook, context construction allocates
closures and an unused `Response`, and middleware adds one closure per step.
None of these are individually fatal; together they explain the measured gap
against bare Bun/Elysia (`06-performance/`).

The data runtime is more carefully layered (engine seals respected, transactions
well integrated with the ambient scope), with the main risks being process-global
state and Postgres-only assumptions.
