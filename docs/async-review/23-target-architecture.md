# 23 — Target Architecture

Status: Phase 21 output. The greenfield design of doc 20, reconciled with what
exists today. This is the architecture I recommend approving.

## 1. Decision summary

- **Keep** the three packages and their boundaries.
- **Keep** OpenWorkflow as the durable workflow engine for v1.
- **Keep** the in-process event bus for local domain events.
- **Extend** `@kwivajs/events` with an envelope, versions, and outbox/inbox
  contracts.
- **Rework** `@kwivajs/jobs` around an async-first durable queue contract with
  leases, heartbeats, persisted attempts and a distributed scheduler.
- **Keep** pg-boss as the first durable backend, behind that contract.
- **Add** shared execution metadata and primitives to `@kwivajs/core`.
- **Do not** add a broker, a workflow DSL, a saga engine or a new durable
  engine in v1.

## 2. Package responsibilities

| Package                 | Current                                           | Target                                                                                                                               |
| ----------------------- | ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| `@kwivajs/core`         | context, logger, validation, transaction ALS      | + `ExecutionMetadata`, capture/scope helpers, error taxonomy, backoff, idempotency-key derivation                                    |
| `@kwivajs/events`       | contracts, local bus, listeners, fakes            | + envelope, version registry/upcasters, delivery classes, outbox/inbox/relay contracts, listener isolation                           |
| `@kwivajs/jobs`         | jobs, memory queue, worker, scheduler, job outbox | + async queue contract with capabilities, lease/heartbeat worker, persisted failure store, distributed scheduler, event-relay driver |
| `@kwivajs/jobs-pg-boss` | pg-boss mirror adapter                            | A conforming durable backend: reserve/lease, extend, complete, retry, fail, stats, health                                            |
| `@kwivajs/workflows`    | OpenWorkflow wrapper                              | + version registry, event bridge, `step.emit`, compensation helper, tenant/trace context, inspection                                 |
| `@kwivajs/data`         | SQL engine                                        | + `event_outbox` / `event_inbox` stores and migrations, when the app uses them                                                       |
| `@kwivajs/http`         | realtime bridge                                   | unchanged; forwards metadata where available                                                                                         |
| `@kwivajs/cli`          | worker commands                                   | + unified `queue:work`, `workflows:work`, inspector commands with tenant/permission checks                                           |
| `@kwivajs/testing`      | boot harness                                      | + fakes for the new contracts and fault-injection helpers                                                                            |

## 3. Dependency graph

Unchanged from doc 00 (acyclic). The target adds **no** package edge:

```mermaid
graph TD
  core["@kwivajs/core"]
  events["@kwivajs/events"] --> core
  jobs["@kwivajs/jobs"] --> core
  workflows["@kwivajs/workflows"] --> core
  pgboss["@kwivajs/jobs-pg-boss"] --> jobs
  data["@kwivajs/data"] --> core
  http["@kwivajs/http"] --> core
  http --> events
  http --> data
  cli["@kwivajs/cli"] --> events
  cli --> jobs
  cli --> workflows
  testing["@kwivajs/testing"] --> events
  testing --> jobs
  testing --> workflows
  jobs -. "injected event relay" .-> events
  workflows -. "injected event bridge" .-> events
  events -. "injected queue/outbox store" .-> jobs
```

## 4. Event model

```ts
// Contract
const OrderPlaced = defineEvent({
  name: "order.placed",
  version: 1,
  schema: orderPlacedSchema,
  delivery: "durable", // local (default) | durable
  broadcast: (e) => `orders.${e.orderId}`,
});

// Local publication
await emit(OrderPlaced, { orderId, total });

// Reliable integration publication (inside a transaction)
await publish(OrderPlaced, { orderId, total });
```

- **Envelope**: `id, name, version, kind, occurredAt, publishedAt, source,
tenantId, actor, correlationId, causationId, traceId, attempt, payload`
  (doc 03 §2).
- **Local delivery**: in-process, awaited or after-response; declared on the
  event; `afterCommit` uses core's transaction scope.
- **Durable delivery**: appended to `event_outbox` in the caller's
  transaction; relayed at-least-once; consumers dedupe via `event_inbox`.
- **Listeners**: `defineListener({ on, handle, queue?, idempotency?,
priority?, once? })`; local listeners run isolated; queued listeners become
  durable jobs carrying the envelope.
- **Guarantees**: local = at-most-once; durable = at-least-once with
  effectively-once processing for idempotent consumers. Exactly-once is never
  claimed.
- **Taxonomy**: one contract, `kind` and `delivery` express the category.

## 5. Job model

```ts
const SendReceipt = defineJob({
  name: "mail.send-receipt",
  input: receiptSchema,
  queue: "mail",
  retries: {
    max: 5,
    backoff: "exponential",
    jitter: true,
    retryOn: isTransient,
  },
  timeoutMs: 30_000,
  concurrencyKey: (input) => `tenant:${input.tenantId}`,
  idempotencyKey: (input) => `receipt:${input.orderId}`,
  handler: async (input, ctx) => {
    /* ctx.signal, ctx.tenantId, ctx.traceId */
  },
});
```

- **Context**: `id, name, version, queue, attempt, maxAttempts, tenantId,
actor, correlationId, traceId, signal, deadlineAt, logger, idempotencyKey`.
- **Queue contract** (async, capability-aware): `capabilities, enqueue,
reserve, extend, complete, retry, fail, release, get, stats, start, stop,
health` (doc 20 §5.2).
- **Records**: status, attempts, priority, runAt, timestamps, last error,
  tenant, unique key, lease owner/expiry. History is append-only.
- **Worker**: lease + heartbeat + abort + settlement in `finally`.
- **Scheduler**: leader lock + `scheduler_runs` + distributed overlap.
- **Failure store**: database-backed; retry/prune/clear are audited admin
  operations.
- **Guarantees**: at-least-once execution; duplicate work possible; handlers
  must be idempotent; per-record state persisted across restarts.

## 6. Workflow model

- `defineWorkflow({ name, version, schema, retryPolicy, concurrencyKey?,
schedules })`; `name` is the durable identity, `version` selects the
  implementation.
- Run/step state stays in OpenWorkflow's backend.
- **Version registry**: `[name, version] → definition`; runs are executed by
  the matching version; versions are retired only when no in-flight runs use
  them.
- **Event bridge**: `triggerOn: OrderPlaced` starts runs with
  `idempotencyKey = envelope.id`; `step.emit(event, payload)` writes through the
  outbox and is memoized by the step.
- **Compensation helper**: `const compensate = useCompensation(step);
compensate.add(() => step.run("refund", ...));` runs in reverse order when the
  handler throws.
- **Context**: tenant/actor/correlation/trace in the engine run context.
- **Inspection**: list/get runs and steps through the CLI.
- **Guarantees**: durable replay, at-least-once steps, parked waits,
  lease-based recovery. Step side effects can duplicate.

## 7. Shared execution infrastructure

In `@kwivajs/core` (already a dependency of all three):

- `ExecutionMetadata` and `captureExecutionMetadata()`.
- `withExecutionMetadata(metadata, fn)` ALS scope.
- Error taxonomy: `RetryableError`, `PermanentError`, `CancelledError`
  (plus existing `ValidationError`).
- `computeBackoff()` used by jobs and event listener retries.
- `deriveIdempotencyKey(parts)`.
- `SerializedError` with message, name, code, stack and cause.

This is deliberately small. It is shared semantics, not a shared engine.

## 8. Persistence boundaries

| Data                                  | Owner                                                          |
| ------------------------------------- | -------------------------------------------------------------- |
| Event outbox/inbox rows               | `@kwivajs/events` contract, `@kwivajs/data` SQL implementation |
| Job records and leases                | queue backend (pg-boss or Kwiva-owned Postgres schema)         |
| Failed jobs                           | `@kwivajs/jobs` store contract                                 |
| Scheduler locks/runs                  | `@kwivajs/jobs`                                                |
| Workflow runs/steps/schedules/signals | `@kwivajs/workflows` via OpenWorkflow                          |
| Batch/unique/throttle state           | backend or database store; memory only in tests                |

## 9. Application lifecycle

Startup:

1. Load and validate config (events, jobs, workflows).
2. Install the event bus; mount listener units once the app context exists.
3. Initialize the durable queue backend (if configured) and the workflow runtime
   (only if workflows are configured).
4. Start the scheduler leader loop and worker loops in the process role that
   owns them (`web`, `worker`, or both).

Shutdown:

1. Stop accepting new work (stop scheduler ticks, stop reserving).
2. Abort or drain in-flight work within a configurable deadline; release the rest.
3. Stop the workflow worker, then its backend.
4. Dispose the event bus and close the queue backend.

Importing any package must never start a worker or open a connection.

## 10. ORM and HTTP integration

- HTTP: capture metadata at the edge; pass it into events, jobs and workflows.
  Keep the existing per-request after-response scope. Do not rely on it for
  durability.
- ORM: one transaction scope in core. Jobs and events register commit/rollback
  callbacks there. Integration events use the outbox row in the same
  transaction. Model hooks remain a separate bridge.
- Background units never inherit request-scoped service state; they receive
  serialized metadata and resolve services through explicit app context or
  imports.

## 11. Observability

- Trace/correlation metadata propagated end to end.
- Metrics: queue depth and age, job latency/attempts/failures, worker
  utilization, event outbox/inbox lag, workflow runs by status and step
  duration.
- Inspection: persisted job/run/step records exposed by CLI and a future panel.
- Health: queue backend, worker, scheduler leader, relay lag.
- Logs keep structured fields; payload logging stays off by default.

## 12. Failure and recovery semantics (the guarantee table)

| Failure                     | Event                                         | Job                                           | Workflow                                  |
| --------------------------- | --------------------------------------------- | --------------------------------------------- | ----------------------------------------- |
| Process crash before work   | durable event survives in outbox              | durable job survives in backend               | run survives in backend                   |
| Crash during work           | relay retries                                 | lease expires, redelivery, possible duplicate | lease expires, replay, step may duplicate |
| Crash after side effect     | at-least-once                                 | at-least-once                                 | at-least-once step                        |
| Commit then publish failure | outbox row remains                            | backend record remains                        | n/a                                       |
| Rollback                    | outbox row rolls back; local callback dropped | deferred dispatch dropped                     | n/a                                       |
| Duplicate delivery          | inbox dedupe                                  | idempotency key / handler                     | step memoization / idempotency key        |
| Backend outage              | relay backs off                               | worker backs off; dispatch fails loudly       | worker retries                            |
| Shutdown mid-work           | relay stops after current batch               | abort/drain with deadline                     | worker stops, lease released              |

## 13. Explicitly deferred

Exactly-once execution, a full saga engine, event sourcing as the app's source
of truth, a distributed rate limiter beyond shared database counters, an
external broker/Kafka-style consumer groups, multi-region queues, a custom
workflow engine, and a workflow DSL.

## 14. Why this is incremental

Every element lands inside an existing package or in `@kwivajs/core`; no new
package edge or engine is required. The first shippable slice (envelope +
transaction scope + lease worker) already closes the critical correctness gaps
without touching the workflow engine. The roadmap in doc 25 orders the rest.
