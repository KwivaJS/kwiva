# 04 — Event Dispatch and Listeners

Status: Phase 4 output.

## 1. Registration

| Concern | Implementation |
| --- | --- |
| Event registration | `mountEventUnits` registers each discovered event into the bus catalog |
| Listener registration | Discovered listener/subscriber units are mounted at boot via `attach(bus, {ctx, name})` |
| Multiple listeners | Supported: per-event registry holds named sets |
| Priority | `SubscribeOptions.priority`, highest first, ties in registration order |
| Once | Supported, removes the entry before invoking |
| Wildcards | Bus `onPattern` with `*` globs; listeners may target patterns |
| Duplicate registration | Same event identity registered twice is idempotent; a **different** event registered under an existing catalog name silently overwrites it (`define-event-bus.ts:181-188`) |
| Dynamic registration | `event.on` and `bus.on` work at any time |
| Startup behavior | Inert until mounted; no import-time attachment |

## 2. Dispatch semantics (actual)

| Method | Semantics |
| --- | --- |
| `event.emit(data)` | Awaited; validates; handlers run **concurrently**; resolves when all settle; rejects on the first failure |
| `event.emitUntil(data)` | Awaited; sequential; stops at the first non-`undefined` result; aborts on error |
| `event.emitMany(list)` | Sequential `emit` per item |
| `bus.emit(event, payload)` | Middleware chain → pattern listeners → `event.emit` |
| Bus driver `sync` | Awaits the chain |
| Bus driver `afterResponse` | Schedules the whole chain on core `afterResponse`; outside a request scope it becomes a microtask |
| `queued: true` event | Every subscription is wrapped in `afterResponse` |
| `defer(cb, names)` | Buffers emissions until the callback succeeds; discards on failure |
| Listener `queue` | Injected driver if present; otherwise `afterResponse` + in-process retry |

Key properties:

- **Listener order is not sequential for `emit`.** Concurrent execution means
  side-effect order is scheduler-dependent even though the array is priority
  sorted.
- **Failure isolation is partial.** `Promise.all` surfaces the first rejection;
  the remaining handlers still run, but any later rejection is dropped without
  logging (`dispatch.ts:21-32`).
- **`emitUntil` does not run later handlers after an error.**
- **Reentrancy is unguarded.** A handler may emit the same event recursively;
  there is no depth limit.
- **No listener timeout or abort signal.**
- **Pattern listener failures are isolated** and logged (`ops.ts:34-62`).
- **Synchronous and asynchronous behavior is implicit.** `emit` is always
  async, but whether delivery is awaited or deferred depends on the event's
  `queued` flag and the bus driver, both of which can be changed by config.

## 3. Subscriptions

- `event.on(listener, handler, options)` returns an unsubscribe closure.
- Bus subscriptions wrap the event subscription and are tracked for
  `bus.dispose()`.
- `event.forget()` removes all subscriptions on one event.
- `disposeEventBus()` runs mount cleanups, then disposes the bus.
- Subscriptions are process-local; there is no distributed subscription or
  consumer group.
- Concurrency: all subscribers receive every emission; there is no competing
  consumer model.

## 4. Delivery guarantees

| Guarantee | Current behavior |
| --- | --- |
| At-most-once | Yes for in-process delivery |
| At-least-once | **No** (no persistence/ack) |
| Exactly-once | **No** |
| Duplicate detection | **No** |
| Acknowledgement | **No concept** |
| Retry | Only queued listeners through the in-process retry helper; not durable |
| Ordering | Priority order at snapshot time, but concurrent execution; no cross-emission ordering |
| Persistence | **None** |
| Replay | **None** |
| Consumer offsets/checkpoints | **None** |

Distinction that must remain explicit:

- Publication succeeded ≠ listener ran.
- Listener ran ≠ its external side effect succeeded.
- `emit` resolving means every handler promise settled successfully (for
  `emit`), not that any side effect was committed.

## 5. Findings

| ID | Severity | Finding | Evidence |
| --- | --- | --- | --- |
| EV-06 | MEDIUM | Non-first listener failures are silently discarded | `dispatch.ts:21-32` |
| EV-07 | MEDIUM | No listener timeout, cancellation, or abort signal | `define-listener.ts` options |
| EV-08 | MEDIUM | Catalog name collision silently overwrites a different event | `define-event-bus.ts:181-188` |
| EV-15 | MEDIUM | `emit` runs listeners concurrently, so ordering is not guaranteed despite priority sorting | `dispatch.ts:26-28` |
| EV-16 | MEDIUM | Dispatch mode (awaited vs after-response) is implicit and config-dependent | `define-event.ts:61-62,202-212`; `ops.ts:64-74` |
| EV-17 | LOW | Recursive emission has no depth guard | no guard in `emit` |
| EV-18 | LOW | Subscriptions are process-local only; no consumer groups | `subscribers.ts` |
| EV-19 | POSITIVE | Priority/once/wildcards/fakes/defer provide good developer ergonomics | `subscribers.ts`, `bus/ops.ts`, `testing/fake.ts` |
