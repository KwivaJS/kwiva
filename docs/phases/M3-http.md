# M3 — HTTP

**Goal:** `@kwiva/http` package: Elysia server and route engine, request pipeline, middleware, WebSocket.

**Depends on:** M1.
**Enables:** M4 (UI uses routes), M5 (auth middleware runs in pipeline).

---

## Skills to load

| Skill | When |
| --- | --- |
| `clean-architecture` | All batches — engine seal (Elysia) |
| `api-and-interface-design` | Batch 3.2 — route builder API |
| `nodejs-backend-patterns` | Batch 3.3 — middleware pipeline |
| `error-handling-patterns` | Batch 3.4 — error mapping |
| `typescript-advanced-types` | Batch 3.2 — route type inference |
| `security-and-hardening` | Batch 3.5 — CORS, rate limiting |
| `verification-before-completion` | M3 gate — final verification |

---

## Batch 3.1 — Elysia server bootstrap

**Skills:** `clean-architecture`

**Description:** Implement the HTTP server on Elysia (ADR-0011): create the
app, wire the request pipeline, and expose the `AppServer` lifecycle.

### Checklist

- [ ] Install `elysia` (pin `elysia@^2.0.0-beta` per ADR-0011; if the beta
      line fails the gate, fall back to `elysia@1.4.30` and note it in
      `ADR-0011-elysia-http-engine.md`)
- [ ] Create `packages/http/src/server.ts`
- [ ] `createServer(app)` — builds the Elysia app and routes requests through
  the pipeline:
  - Hooks map 1:1 to the documented lifecycle
    (`onRequest → onParse → onTransform → beforeHandle → handler →
    afterHandle → mapResponse → onError → onStop`)
  - WebSocket upgrade is served by Elysia `.ws()` for `api.ws()` routes
  - Serves static assets in production (Elysia static plugin, sealed here)
- [ ] `AppServer` type: `{ start(), stop(), port, url }`
- [ ] Dev mode: serve through the CLI dev middleware (HMR)
- [ ] Production mode: serve built assets
- [ ] Integration test: start server, make HTTP request, verify response

### Documentation

- `docs/framework/adr/ADR-0011-elysia-http-engine.md` — Elysia as engine
- `docs/framework/11-server.md#request-lifecycle` — pipeline order

### Commit

```
feat(http): implement Elysia server bootstrap
```

---

## Batch 3.2 — Elysia route builder

**Skills:** `api-and-interface-design`, `typescript-advanced-types`

**Description:** Implement `defineController` (unified signature, ADR-0007),
the route builder, and `defineMiddleware`. Convention-based naming: const name
IS the identity — no string name argument. Const names must end with
`Controller` or `Middleware` suffix. Builder calls compile to Elysia routes.

### Checklist

- [ ] Create `packages/http/src/define-controller.ts`
- [ ] `defineController(options)` (ADR-0007):
  - Single object form: `const PostsController = defineController({ prefix, middleware, routes: (api) => void })`
  - No string name argument — const reference is the identity
  - Const names must end with `Controller` suffix
  - Route ids derive from const name + verb + path
- [ ] Route builder: `api.get(path, route)`, `api.post(path, route)`, etc.,
  compiling to Elysia `get`/`post`/... registrations
- [ ] WebSocket: `api.ws(path, options)` — async generator handler, compiled
  to Elysia `.ws()`
- [ ] Route-options object: `{ input?, output?, middleware?, handler, summary?, tags?, deprecated?, openAPI? }`
- [ ] `input`/`output` are Standard Schema contracts (Valibot by default,
  Zod permitted; no TypeBox `t` in app-facing surface) — validated by Elysia's
  `onParse`/`onValidation` hooks (ADR-0011)
- [ ] Route id derivation: `controllerConstName.verb` from path segment
- [ ] Create `packages/http/src/define-middleware.ts`
- [ ] `defineMiddleware(step)` factory — no string name, const is identity
  - Const names must end with `Middleware` suffix
- [ ] Types: `Controller`, `RouteDefinition`, `MiddlewareDefinition`

### Documentation

- `docs/framework/11-server.md#routing` — controller and builder
- `docs/framework/11-server.md#route-ids` — id derivation
- `docs/framework/11-server.md#websocket-routes` — WS routes
- `docs/framework/adr/ADR-0007-definecontroller-signatures.md` — signature rules
- `docs/framework/adr/ADR-0011-elysia-http-engine.md` — contract compilation

### Commit

```
feat(http): implement defineController and route builder
```

---

## Batch 3.3 — Request pipeline

**Skills:** `nodejs-backend-patterns`

**Description:** Implement the request pipeline with all lifecycle phases
in order, as Elysia hooks mapped 1:1 to the documented phase names.

### Checklist

- [ ] Create `packages/http/src/pipeline.ts`
- [ ] Map lifecycle phases to Elysia hooks in order:
  `onRequest → onParse → onTransform → beforeHandle → [handler] → afterHandle → mapResponse → onError → onStop`
- [ ] `onParse`: validate input against the route's Standard Schema contract
- [ ] `onTransform`: apply defaults, casts, normalization
- [ ] `beforeHandle` / `afterHandle`: middleware pre/post pass
- [ ] `mapResponse`: serialize output, set headers, commit session
- [ ] `onError`: map exceptions to error contract, log via core logger
- [ ] `onStop`: release resources, flush logs
- [ ] `error()` helper: return error response from any phase
- [ ] Integration tests: full lifecycle with mock middleware

### Documentation

- `docs/framework/11-server.md#request-lifecycle` — phase table
- `docs/framework/11-server.md#middleware-nesting` — middleware ordering

### Commit

```
feat(http): implement request pipeline with lifecycle phases
```

---

## Batch 3.4 — Error mapping + validation `[parallel with 3.3]`

**Skills:** `error-handling-patterns`

**Description:** Implement error mapping from `KwivaError` to HTTP responses,
and validation error formatting.

### Checklist

- [ ] Create `packages/http/src/error-map.ts`
- [ ] Map `KwivaError` codes → HTTP status codes
- [ ] Standard error response shape: `{ error: { code, message, requestId, fields? } }`
- [ ] Validation error shape: `{ error: { code: 'VALIDATION', fields: { ... } } }`
- [ ] Custom error registration in config
- [ ] Tests: each error code → correct HTTP status + response shape

### Documentation

- `docs/framework/11-server.md#error-handling` — error handling section
- `docs/framework/11-server.md#the-taxonomy` — error codes
- `docs/framework/11-server.md#response-shape` — response format

### Commit

```
feat(http): implement error mapping and validation responses
```

---

## Batch 3.5 — WebSocket + presence + channels

**Skills:** `nodejs-backend-patterns`

**Description:** Implement WebSocket route support on Elysia `.ws()`,
presence tracking, and pub/sub channels.

### Checklist

- [ ] Create `packages/http/src/websocket.ts`
- [ ] `api.ws(path, options)` route declaration on the builder, served by
      Elysia `.ws()` (ADR-0011)
- [ ] WebSocket handler as async generator (adapter over Elysia's
      message/open/close hooks)
- [ ] Auth on WS: middleware runs during HTTP upgrade handshake
- [ ] Create `packages/http/src/presence.ts`:
  - `presence(channel)` — join/leave tracking
  - `.onJoin(callback)`, `.onLeave(callback)`
  - `.join(roomId, user)`, `.leave(roomId, user)`, `.members(roomId)`
- [ ] Create `packages/http/src/channel.ts`:
  - `channel(name)` — pub/sub topic
  - `.policy(check)` — access control
  - `broadcast(channel, event)` — server-side emit
- [ ] Integration test: connect WS, receive events, disconnect

### Documentation

- `docs/framework/11-server.md#websocket-routes` — WS routes
- `docs/framework/11-server.md#presence-tracking` — presence
- `docs/framework/11-server.md#broadcast-and-channels` — channels

### Commit

```
feat(http): implement WebSocket routes, presence, and channels
```

---

## Batch 3.6 — OpenAPI + SSE + package exports

**Skills:** `api-and-interface-design`

**Description:** Add OpenAPI spec rendering, SSE streaming helper, and
finalize all package exports.

### Checklist

- [ ] Create `packages/http/src/openapi.ts`:
  - Render OpenAPI 3.1 spec from route manifest (IR)
  - `/openapi.json` endpoint
  - `/docs` endpoint (Scalar UI)
- [ ] Create `packages/http/src/stream.ts`:
  - `stream(controller => ...)` helper for SSE routes (async iterables
    streamed as server-sent events)
  - Heartbeat, event IDs, reconnection
- [ ] Export all public surface from `packages/http/src/index.ts`:
  `defineController`, `defineMiddleware`, `defineRoute`, `AppServer`,
  `channel`, `broadcast`, `presence`, `error`, `stream`
- [ ] Verify engine-seal test passes (`elysia` only in sealed files)
- [ ] Verify graph gate passes

### Documentation

- `docs/framework/11-server.md#openapi` — spec rendering
- `docs/framework/11-server.md#streaming-and-server-sent-events` — SSE
- `docs/framework/06-package-map.md` — @kwiva/http surface

### Commit

```
feat(http): add OpenAPI rendering, SSE, and finalize exports
```

---

## M3 gate

```bash
cd packages/http
bun run typecheck
bun test
cd ../..
bun test test/functionality/
```

Create changeset: `@kwiva/http` — minor bump — "Elysia routes, pipeline, WebSocket, OpenAPI, SSE."

### What DONE looks like

- `packages/http/src/server.ts` exports `createServer`, `AppServer`
- `packages/http/src/define-controller.ts` exports `defineController` (convention-based naming, `Controller` suffix)
- `packages/http/src/define-middleware.ts` exports `defineMiddleware` (convention-based naming, `Middleware` suffix)
- `packages/http/src/pipeline.ts` exports pipeline with all lifecycle phases
- `packages/http/src/websocket.ts` exports WS route support
- `packages/http/src/presence.ts` exports `presence`
- `packages/http/src/channel.ts` exports `channel`, `broadcast`
- `packages/http/src/openapi.ts` exports OpenAPI rendering
- `packages/http/src/stream.ts` exports SSE `stream` helper
- `elysia` imports sealed in their respective files
- All type-check and pass tests
- Engine-seal and graph gates pass
- Changeset created
