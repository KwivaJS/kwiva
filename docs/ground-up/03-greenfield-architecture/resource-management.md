# Resource management

> Ownership, disposal, limits and leak prevention for every runtime resource.

## 1. Ownership tree

```
AppInstance
├─ HttpServer ──────────── stop listening, close connections
├─ Database ────────────── destroy pool | close PGlite
├─ Cache / Kv ──────────── disconnect driver
├─ Storage ─────────────── dispose adapter
├─ Queue engine ────────── stop, flush
├─ Worker / scheduler ──── drain, stop
├─ Workflow runtime ────── stop worker, close backend
└─ Provider instances ──── dispose reverse creation order
```

Every resource is acquired through an owner that registers its disposer at
creation time. Nothing is disposed by convention or by remembering to call a
global function.

## 2. Disposable contract

```ts
type Disposer = () => void | Promise<void>;
function acquire<T>(
  create: () => Promise<T>,
  dispose: (v: T) => Disposer
): Promise<T>;
```

- Acquisition registers the disposer before the value is returned.
- Disposal is idempotent.
- Errors during disposal are collected, logged, and do not stop remaining disposals.
- Async disposers run sequentially in reverse order (predictable), with a timeout.

## 3. Scopes

| Scope       | Created           | Disposed        | Holds                                                 |
| ----------- | ----------------- | --------------- | ----------------------------------------------------- |
| App         | `createApp`       | `close`         | singletons, pools, server, workers                    |
| Request     | per request       | end of request  | request-scoped providers, staged headers, `waitUntil` |
| Transaction | `transaction()`   | commit/rollback | savepoint, callbacks                                  |
| Job         | per job execution | after ack/fail  | job-scoped providers, logs                            |
| Test        | `createTestApp`   | `close`         | overrides, fakes                                      |

A child scope never outlives its parent. `waitUntil` tasks are drained before the request scope closes (or explicitly detached to the app scope with a limit).

## 4. Specific resources and rules

| Resource              | Rule                                                                                 |
| --------------------- | ------------------------------------------------------------------------------------ |
| HTTP server           | one per instance; `stop()` idempotent; shutdown drains first                         |
| DB connection         | owned by instance; pool sized by config; `connectionTimeout` honored                 |
| PGlite                | owned by instance; ambient pointer removed on close                                  |
| Cache/KV              | instance-scoped; driver disconnected on close                                        |
| Storage adapter       | lazily created per disk; disposed on close                                           |
| WebSocket connections | tracked per instance; closed with code 1001 on shutdown; inbox bounded               |
| Streams               | cancel propagates to the source; no unbounded buffering                              |
| Timers                | owned by the scope that created them; cleared on dispose; no unref'd fire-and-forget |
| `waitUntil`           | per-request set, global set for shutdown drain, bounded by policy                    |
| File handles          | `Bun.file` lazy; explicit writer close                                               |
| Workers               | terminated on close                                                                  |

## 5. Limits and backpressure

Configurable, with safe defaults:

- `maxRequestBodySize`, `idleTimeout`, `headersTimeout`.
- WebSocket inbox size + overflow policy (close / drop-oldest / await).
- `waitUntil` max pending per request.
- Stream backpressure via the platform stream.
- Connection pool max, idle timeout, max lifetime.
- Shutdown drain timeout.

## 6. Leak detection

- Tests: after `app.close()`, assert that open handles, active requests,
  pending `waitUntil`, and subscriptions are zero (the harness exposes counters).
- Dev: optional warnings when a request scope closes with pending tasks or a
  transaction is still open.
- No process-global registries that survive `close()`.

## 7. Failure semantics

| Failure                      | Behavior                                 |
| ---------------------------- | ---------------------------------------- |
| Disposer throws              | log, continue, aggregate                 |
| Drain timeout                | log pending resources, continue shutdown |
| Close called twice           | no-op                                    |
| Close during boot            | abort boot, dispose                      |
| Request handler leaks a task | dev warning; bounded in prod             |

## 8. Multi-instance

Two apps in one process must have disjoint resource sets: separate server
instances (different ports or `handle()`), separate DB handles, separate caches.
No resource may be stored in a module-level variable.

## 9. Anti-patterns rejected

- Module-global singletons for mutable state.
- Fire-and-forget promises without a scope or error handler.
- Timers that outlive their request.
- `process.exit()` inside libraries.
- Closing a shared pool from a request.
- Unbounded queues.

## 10. Acceptance criteria

1. `close()` is idempotent and leaves zero open resources in tests.
2. A failing disposer does not prevent others.
3. Two apps boot and close independently with no cross-talk.
4. Shutdown completes within the configured timeout under load.
5. WS inbox and `waitUntil` are bounded.
