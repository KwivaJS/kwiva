# Wave 1 · HTTP engine

> Owner: Agent H. Path: `packages/http/src/**` only.
> Design reference: `03-greenfield-architecture/http-engine.md`,
> `routing-engine.md`, `middleware-engine.md`.
> Non-overlap rule: do not edit `packages/core`, `packages/data`, root files or
> `test/functionality`.

## 1. Goal

Replace the Elysia-mediated dispatch with a Kwiva-owned Bun HTTP engine while
keeping the existing controller/contract/manifest API working. The functional
suite must stay green, and the ping benchmark must improve substantially.

## 2. Deliverables (new files)

```
packages/http/src/engine/
  router.ts        radix tree + static map; typed params
  router.test.ts
  context.ts       one-object context with shared methods and lazy fields
  context.test.ts
  chain.ts         compiled middleware pre-pass runner (one next per request)
  chain.test.ts
  pipeline.ts      parse → validate → middleware → authorize → handler → shape
  pipeline.test.ts
  server.ts        Bun.serve kernel (listen/handle/close), WS upgrade
  server.test.ts
  responses.ts     json/text/html/redirect/noContent/file/stream helpers
  errors.ts        one boundary + contract rendering
```

Plus routing precedence/405 in `src/engine/router.ts`.

## 3. Integration constraints

- `defineController`, `defineContract`, `defineRoute`, the builder and the
  manifest keep their public API.
- `createServer()` may keep its name but must return a Bun-backed server. A
  temporary Elysia bridge is allowed only if the new engine is the one serving.
- `ctx` keeps its documented fields (`json`, `text`, `html`, `redirect`,
  `noContent`, `stream`, `waitUntil`, `header`, `setHeaders`, `input`, `params`,
  `query`, `body`, `headers`, `cookies`, `ip`, `store`, `bound`, `session`, `user`,
  `can`, `context`).
- `getElysia` is removed or throws a migration error; report the break.
- No new dependency.
- No edit to `packages/core`.

## 4. Required behavior

1. Static route: O(1) map, no params allocation.
2. Dynamic route: radix match, params object only when matched.
3. Precedence: static > param > wildcard, independent of registration order.
4. 404 vs 405 with `Allow`.
5. Middleware pre-pass: same semantics (short-circuit, `next(extension)`),
   one `next` per request.
6. Validation: the existing Standard Schema sections, same error shape.
7. Error boundary: the existing `ErrorBody` contract.
8. Header staging: `set-cookie`/`vary` accumulate, others replace.
9. `trustProxy`: use the Bun server's `requestIP` unless explicitly trusted.
10. WebSocket handshake uses the same auth/validation phases.
11. `waitUntil` drained on shutdown.
12. No `Response` allocated unless requested by the context.

## 5. Acceptance

- [ ] `bun test packages/http` green (existing + new tests).
- [ ] `bun run typecheck` green.
- [ ] Existing examples that exercise HTTP still typecheck.
- [ ] A local benchmark of ping/param/json/mw3 recorded before/after.
- [ ] Ping at least 2× the current Kwiva baseline (12,144 RPS), ideally ≥ 20k.
- [ ] No public engine types added.
- [ ] Report lists every removed export.

## 6. Suggested implementation order

1. Router (pure, testable) + precedence/405 tests.
2. Context factory (measure allocations).
3. Chain runner.
4. Pipeline over the existing route definitions.
5. Server kernel (`Bun.serve`) + WS upgrade.
6. Bridge the existing mount/boot to the new engine.
7. Benchmark and iterate.

## 7. Notes and hazards

- Bun's `server.upgrade` must be called with a `Headers` instance (the current code patches it for Elysia RC; the new server can pass Headers directly).
- Body parsing: JSON/text/formData/File; only when the route declares a body.
- `Bun.serve` limits: port, hostname, maxRequestBodySize, idleTimeout.
- Keep `handle(request)` working for in-process tests.
- Do not delete existing tests to make the suite pass; adapt them through the public API.
