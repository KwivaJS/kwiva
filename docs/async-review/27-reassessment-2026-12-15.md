# 27 — Reassessment Addendum (2026-12-15)

Status: supersedes conflicting statements in docs 05, 07, 08, 09, 10, 21, 22
and 25. The original audit was written against an earlier working tree.

## 1. Verified current state

Re-read on 2026-12-15; suites: jobs 162, events 73 (76 after this addendum's
event fixes), jobs-pg-boss 23, workflows 15 — all pass.

Resolved or materially improved:

| Old finding                           | Current evidence                                                                                                                                            |
| ------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Synchronous queue contract (H-5)      | `QueueEngine` is async-native with `lease`, `heartbeat`, `ack`, `fail({retryAfterMs})`, `due`, `size`, `clear`, `has` (`packages/jobs/src/queue/engine.ts`) |
| Durable acquisition unwired (CRIT-5)  | Worker leases from the engine (`worker/worker.ts:268`) and heartbeats (`worker/settlement.ts:16-42`)                                                        |
| No heartbeat (JB-21)                  | Implemented; `lostLeases` blocks settlement after lease loss                                                                                                |
| pg-boss mirror inconsistency (JB-24)  | Mirror removed; pg-boss is the queue (`packages/jobs-pg-boss/src/engine.ts`)                                                                                |
| Failed jobs memory-only (JB-05/JB-34) | `FailedRegistry` contract plus SQL driver (`jobs-pg-boss/src/failed-registry.ts`), instance-owned by `JobRuntime`                                           |
| Outbox memory-only (JB-06)            | SQL outbox keyed by the job registry (`jobs-pg-boss/src/outbox.ts`); relay still not scheduled                                                              |
| Duplicated event retry loop (M-15)    | `listener/retry.ts` deleted; queued listeners warn and run once without a driver                                                                            |
| Global bus/engine seams               | `EventsRuntime` and `JobRuntime` are instance-owned; global accessors deprecated                                                                            |

Still open (verified):

- No event envelope, metadata, versioning, outbox or inbox.
- `afterCommit` had no installed hook; fixed in this addendum (see §2).
- Retries still run in-process; the backend `retryAfterMs` is unused by the worker.
- No abort signal; shutdown cannot cancel retry sleeps.
- Scheduler has no leader lock or last-run state; rate/overlap/unique state is
  process-local.
- Tenant/actor/trace are not captured into background execution.
- Listener queue driver and outbox relay are not composed at boot.

## 2. Changes implemented in this pass

### 2.1 Events correctness

- `packages/events/src/bus/transaction.ts`: without a host hook,
  `afterCommit` now uses `@kwivajs/core`'s transaction scope (deferred to commit
  inside a transaction; awaited immediately outside one). Previously it
  silently delivered inside the transaction.
- `packages/events/src/event/dispatch.ts`: `emit` now reports **every**
  listener failure. One failure surfaces as before; multiple failures throw a
  `KwivaError` whose `cause` is an `AggregateError`.
- `packages/events/src/event/define-event.ts` and
  `bus/define-event-bus.ts`: added `KwivaEvent.validate` and the bus validates
  before wildcard/pattern listeners run, so they never observe an invalid
  payload.
- Tests added in `bus/bus.test.ts` and `event/define-event.test.ts`. Events:
  76 pass, typecheck clean.

### 2.2 Core execution metadata

- New `packages/core/src/context/execution-metadata.ts`:
  `ExecutionMetadata` (`tenantId`, `actor`, `correlationId`, `causationId`,
  `traceId`, `requestId`), `captureExecutionMetadata()` (reads the ambient
  tenant/auth/request scopes; W3C `traceparent` parsing), `runWithExecutionMetadata()`
  and `currentExecutionMetadata()`.
- Exported from `packages/core/src/context/index.ts`.
- 7 tests pass in `execution-metadata.test.ts`; core typecheck clean.
- Not yet consumed by events/jobs/workflows.

### 2.3 Distributed scheduler state

- New `packages/jobs/src/schedule/scheduler-store.ts`: `SchedulerStore`
  (`claim`, `markRun`, `lastRun`, `tryLock`, `unlock`) plus a memory store.
- `schedule/scheduler.ts`: per-task stable ids, minute-slot claims, store-based
  overlap locks, `missedRunPolicy` (`skip` | `catch-up-one`) and a lock TTL.
  Two schedulers sharing a store now dispatch one run per slot.
- `schedule/parse.ts`: `previousRun` for missed-slot detection.
- Verified: `bun test` in `packages/jobs` 174 pass, typecheck clean.
- Limitations: the shipped store is single-process; a durable store must
  implement the contract atomically. A claimed slot is not released if the
  overlap lock is held or dispatch fails (the minute is burned). Task ids
  include the array index, so reordering tasks resets durable state.

### 2.4 Workflow version registry and compensation

- `runtime.ts`: version registry with `getRegisteredWorkflowVersions`,
  `isWorkflowVersionRegistered`, `retireWorkflowVersion`; conflict-aware
  registration; paged in-flight-run check before retirement (with `force`).
- `definition/compensation.ts`: `useCompensation(step)` with an ALS-backed
  per-run scope, reverse-order durable compensations, `CompensationError`
  aggregation and no drain on success; `defineWorkflow` runs the handler inside
  the scope.
- `engine/memory-backend.ts`: `claimWorkflowRun` now increments `attempts` like
  the Postgres backend (harness fidelity; previously a failing workflow retried
  forever in the memory backend).
- Verified: `bun test` in `packages/workflows` 23 pass, typecheck clean.
- Limitations: retirement matches versions client-side because the backend has
  no version filter; the engine has no unregister API, so a retired version
  cannot be re-registered without a restart; durable `handle.result()` surfaces
  the serialized error message, not the in-process instance.

### 2.5 Later increments (same audit, committed)

| Commit                | Change                                                                                                                                                                                 |
| --------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `f6073fa`             | Postgres-backed `SchedulerStore` (`createPgBossSchedulerStore`) on pg-boss's connection                                                                                                |
| `9c9c43b`             | Cooperative cancellation: `AbortSignal` in `JobExecutionContext`, timeout aborts, abortable backoff, graceful shutdown with `shutdownGraceMs`, aborted work requeued instead of failed |
| `272b00a`             | Serializable `EventEnvelope` (id, name, version, kind, occurredAt, source, metadata, attempt, payload) reaching handlers, pattern listeners and queued-listener drivers                |
| `3915e65`             | Event outbox/inbox contracts, memory stores, `publish()` and at-least-once `relayOutbox()` with retry/dead-letter                                                                      |
| `fd0dc96`             | Listener idempotency enforced through the event inbox                                                                                                                                  |
| `59e3a39`             | Job retries persisted through the queue backend (`fail({ retryAfterMs, attempts })`) instead of sleeping in the worker                                                                 |
| `3dce40d` / `097f559` | Execution metadata captured at dispatch, exposed in job context, and persisted in the pg-boss envelope                                                                                 |
| `05a8f4c`             | Catalog name collisions rejected; listener timeouts with an abort signal                                                                                                               |
| `b42eb6a`             | Event upcasters; newer-than-supported versions fail closed                                                                                                                             |
| `b9c2451` / `13f8ffb` | Size-budget refactors (no behavior change)                                                                                                                                             |
| `6bac18c`             | Regenerated barrel surface and API reference                                                                                                                                           |

Current suites: events 93, jobs 180, jobs-pg-boss 28, workflows 23, core 280;
functionality suite 32 pass, 0 fail.

Known gaps in these increments:

- The event outbox has memory stores only; no SQL `EventOutboxStore` adapter
  and no scheduled relay at boot.
- The job outbox does not carry execution metadata (only direct dispatch does).
- Release errors (`throttle`/`withoutOverlap`) still sleep in-process because
  they do not consume an attempt.
- The abort signal is cooperative; a handler that ignores it keeps running
  after the worker settles the record.
- The scheduler's durable store exists but is not wired at boot; the memory
  store remains the default.
- No fencing token: a worker that lost its lease skips settlement, but two
  workers can still execute the same job during lease overlap.
- Workflow event bridging, boot composition of the listener driver/outbox
  relay, distributed throttling and trace/metrics export remain open.

### 2.6 Final wave: accepted architecture decisions

Three previously blocked items were unblocked by explicit decisions:

1. **Tenant-in-input (workflows).** `tenantOf` / `envelopeTenant` /
   `tenantInput` helpers; `defineWorkflow({ tenant })` extractor;
   `workflows:inspect --tenant` filters runs by `input.tenantId`. Documented
   as visibility/routing, not authorization.
2. **Per-listener job registry.** `@kwivajs/events` now registers mounted
   listeners (`registerMountedListener`, `getMountedListener`,
   `listMountedListeners`, `MountedListener`). The CLI composes one durable job
   per queued listener with that listener's tries/backoff/queue, registers it on
   the pg-boss engine (`registerJob`), and installs the listener driver
   (`composeListenerJobs`).
3. **App-composed jobs runtime.** `JobsAppOptions.runtime` returns a
   `JobsRuntimeLike`; the boot seam constructs and disposes it; `startAppRuntime`
   uses its worker, relay and scheduler store. `createPgBossJobRuntime` composes
   the engine with the SQL outbox, failed registry, scheduler and throttle
   stores on one connection.

Item 4 (OpenTelemetry export) is deferred by decision. Trace/correlation
metadata is already captured and propagated.

### 2.7 Gates regenerated

- `test/functionality/barrel-surface.snapshot.json`: +21 exports, no removals.
- `docs/framework/api-reference.md` and `scripts/api-reference.data.ts`:
  regenerated.
- Functionality suite: 32 pass, 0 fail. Core suite: 280 pass. Events: 93.
  Jobs: 191. pg-boss: 32. Workflows: 29. Data: 295.

## 3. Revised readiness snapshot

| Area              | Earlier | Now | Reason                                                                                                                                                                                                 |
| ----------------- | ------- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Jobs queue/worker | 2       | 4.0 | Async lease-based contract, heartbeat, pg-boss without mirror, SQL failure/outbox drivers, scheduler store contract + durable store, backend-owned retries, abort signal, metadata in context/envelope |
| Events            | 1.7     | 3.2 | Envelope, versioning/upcasters, outbox/inbox + relay, listener idempotency/timeouts, honest afterCommit, aggregate failures; still memory-only outbox and no boot relay                                |
| Workflows         | 3.5     | 3.8 | Version registry, retirement guard, compensation helper; still no event bridge                                                                                                                         |
| Cross-cutting     | 2.9     | 3.4 | Instance-owned runtimes, core metadata primitive propagated into jobs and events                                                                                                                       |

Production verdict is unchanged in kind: the jobs foundation is now credible,
while events remains the blocking subsystem for reliable async work. The
scheduler's distributed behavior is contractual until a durable store lands.
