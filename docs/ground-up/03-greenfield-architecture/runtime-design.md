# Runtime design

> How the framework behaves at runtime: execution model, request scope,
> concurrency, resources. Greenfield design; current state in
> `01-current-state/runtime-analysis.md`.

## 1. Runtime substrate

Bun is the runtime, and the framework uses it directly:

| Need             | Primitive                                         |
| ---------------- | ------------------------------------------------- |
| HTTP server      | `Bun.serve`                                       |
| Request/response | Fetch `Request`/`Response`                        |
| WebSocket        | `Bun.serve({ websocket })` + `server.upgrade`     |
| SQL              | `Bun.SQL` (production), PGlite (dev/test)         |
| Files            | `Bun.file`, `Bun.write`                           |
| Hashing/crypto   | `crypto.subtle`, `Bun.password` where appropriate |
| Workers          | `Worker` only where CPU-bound work justifies it   |
| Tests            | `bun test`                                        |

There is no Node compatibility layer in the hot path.

## 2. Execution model

### One request, one scope

```
Request
  └─ RuntimeScope (single ALS entry)
      ├─ app: AppContext
      ├─ request: Request
      ├─ tenant?: Tenant
      ├─ auth?: AuthScope
      ├─ transaction?: TransactionScope
      ├─ batch?: BatchScope
      └─ requestServices?: Map<Provider, unknown>
```

Instead of seven `AsyncLocalStorage` instances entered separately, one
`AsyncLocalStorage<RuntimeScope>` is entered once per request. Nested operations
(tenant change, transaction, auth) create a derived scope with `run()` on the same
ALS. This keeps one async-context chain and one object shape.

Rules:

- The scope is immutable per entry; extensions create a new frozen record.
- Background work (`waitUntil`, jobs) captures the scope explicitly and re-enters
  it, rather than reading ambient globals.
- No request data is stored in module-level variables.

### Per-request state

| State                                 | Location                | Lifetime                |
| ------------------------------------- | ----------------------- | ----------------------- |
| Validated input                       | context                 | request                 |
| Provider instances (request lifetime) | scope                   | request                 |
| Transaction                           | scope                   | transaction             |
| Headers staged for the response       | context (one map, lazy) | request                 |
| `waitUntil` tasks                     | context set             | request, drained at end |

### Context shape

One object per request, with shared methods on a prototype (not 17 closures):

```ts
class RequestContextImpl {
  readonly request; readonly url; readonly params; readonly query;
  json(data, init?) { ... }
  text(body, init?) { ... }
  get cookies() { return (this.#cookies ??= parseCookies(this.request)); }
}
```

Lazy getters for expensive fields; no `Response` is allocated unless requested.

## 3. Concurrency

- Bun's event loop handles concurrency; Kwiva code must not block it.
- CPU-bound work goes to a worker only when measured to matter.
- Per-request state is isolated by the scope; services are shared only when
  explicitly singleton and must be thread-safe across concurrent requests
  (JS is single-threaded, but re-entrancy across awaits is real).
- Connection pools are owned by the app instance and sized by config.
- Backpressure: streams are native; WebSocket inboxes are bounded with a policy
  (drop, close, or await) instead of unbounded growth.

## 4. Resource model

Every resource is acquired through an owner that registers its disposer:

```
AppInstance
  ├─ HttpServer       (stop listening, close sockets)
  ├─ Database         (destroy pool / close PGlite)
  ├─ Cache/KV         (disconnect drivers)
  ├─ Jobs worker      (drain, stop scheduler)
  ├─ Workflows worker (stop)
  └─ Providers        (dispose reverse creation order)
```

Shutdown sequence:

1. Stop accepting new work (server close, worker pause).
2. Drain in-flight requests and `waitUntil` tasks with a timeout.
3. Dispose providers in reverse order.
4. Close infrastructure (queues, DB, cache).
5. Log an aggregated error report; never throw from shutdown.

## 5. Multi-instance isolation

Every mutable runtime object is per instance. The only process-wide state allowed
is immutable metadata. Tests must be able to boot two apps with different config,
databases and caches in one process and observe no cross-talk. This is an explicit
acceptance criterion.

## 6. Background execution

One durable-work abstraction for jobs, queued events, mail deferral and scheduled
tasks (see `05-infrastructure/events-and-jobs.md`). Background handlers run in
their own runtime scope, never inside a dead request scope.

## 7. Time model

| Time     | Work                                                                     |
| -------- | ------------------------------------------------------------------------ |
| Import   | definitions only; no IO                                                  |
| Boot     | config, discovery, provider graph, infrastructure connect, route compile |
| Listen   | `Bun.serve`                                                              |
| Request  | match, parse declared input, validate, pre-pass, handler, shape, after   |
| Shutdown | drain, dispose, close                                                    |

## 8. Performance constraints on the runtime

- One ALS entry per request (not seven).
- One context object and one staged-headers map, lazily populated.
- No `next` closure per middleware (shared runner).
- No random UUID unless no request id exists; use a cheap monotonic id otherwise
  (or accept the UUID cost deliberately).
- Logger calls allocate only when the level is enabled.

## 9. Open questions

- **Q-RT1.** Is a composite ALS measurably faster than several ALS instances on
  Bun 1.4? (Must be benchmarked before claiming.)
- **Q-RT2.** Is a class with prototype methods faster than a plain object with
  shared functions in Bun's JIT? (Benchmark.)
- **Q-RT3.** Do we need workers at all in v1? (Defer.)
