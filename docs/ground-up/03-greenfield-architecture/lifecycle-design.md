# Lifecycle design

> One explicit state machine for the application instance and its resources.

## 1. States

```mermaid
stateDiagram-v2
  [*] --> Defined
  Defined --> Created: createApp()
  Created --> Booting: boot()
  Booting --> Ready: providers + modules
  Ready --> Listening: listen()
  Listening --> Closing: close()
  Ready --> Closing: close()
  Booting --> Failed: error
  Created --> Closing: close()
  Closing --> Closed: dispose
  Failed --> Closed: dispose
  Closed --> [*]
```

| State     | Allowed actions                                      |
| --------- | ---------------------------------------------------- |
| Defined   | inspect definition; nothing else                     |
| Created   | configure overrides (tests only), boot               |
| Booting   | no external calls; hooks run                         |
| Ready     | resolve providers, start server/worker, use in tests |
| Listening | serve requests                                       |
| Closing   | stop accepting; drain                                |
| Closed    | none (idempotent close)                              |

Transitions are enforced: `listen()` before `boot()` throws; `close()` from any
state is always allowed and idempotent.

## 2. Boot phases (ordered)

| #   | Phase                                               | Failure behavior       |
| --- | --------------------------------------------------- | ---------------------- |
| 1   | Load + validate config                              | abort                  |
| 2   | Discover units/modules                              | abort                  |
| 3   | Register providers/config schemas                   | abort                  |
| 4   | Resolve provider graph (visibility, cycles)         | abort                  |
| 5   | Instantiate eager singletons                        | abort, dispose created |
| 6   | `onRegister` (modules/plugins, dependency order)    | abort, dispose         |
| 7   | Connect infrastructure (DB, cache, storage, queues) | abort, dispose         |
| 8   | Compile routes and middleware chains                | abort, dispose         |
| 9   | `onReady`                                           | abort, dispose         |
| 10  | Listen / start workers                              | abort, dispose         |

Any abort disposes everything created so far in reverse order and aggregates
errors.

## 3. Shutdown phases

1. Stop accepting new work (`server.stop`, worker pause).
2. Drain in-flight requests and `waitUntil` tasks (with a timeout, default 10s).
3. `onShutdown` hooks, reverse order, errors logged and collected.
4. Dispose providers, reverse creation order.
5. Disconnect infrastructure (queues, DB, cache).
6. Mark closed; report aggregated failures.

Shutdown never throws to the caller and never stops at the first error.

## 4. Hooks

| Hook              | When                                 | May be async         | Can abort boot |
| ----------------- | ------------------------------------ | -------------------- | -------------- |
| `onRegister(app)` | after provider graph resolution      | yes                  | yes            |
| `onBoot(app)`     | after infrastructure connect         | yes                  | yes            |
| `onReady(app)`    | after routes compiled, before listen | yes                  | yes            |
| `onListen(app)`   | server started                       | no (fire-and-forget) | no             |
| `onShutdown(app)` | shutdown starts                      | yes                  | no (logged)    |
| `onClose(app)`    | after disposal                       | yes                  | no (logged)    |

Providers additionally have `dispose(value)`.

## 5. Request lifecycle is separate

The application lifecycle is not the request lifecycle. Each request has its own
scope and cleanup (see `runtime-design.md`), and background jobs get their own
scope. Confusing the two is how request data leaks into singletons.

## 6. Testing lifecycle

`createTestApp()` boots through the same phases with:

- overrides applied at Created,
- no socket required (`handle(request)`),
- `close()` asserted to release resources.

## 7. Timeouts

Each phase can declare a timeout (default: none for boot, 10s for shutdown
drain). A timeout is a failure with the phase name and pending resources in the
error.

## 8. Open questions

- **Q-L1.** Is `Failed` recoverable (retry boot) or terminal? Recommend terminal.
- **Q-L2.** Should shutdown have a global deadline enforced by the framework?
  Recommend yes, configurable.
- **Q-L3.** Do we expose lifecycle events on the event bus for observability?
  Recommend a small, typed set.
