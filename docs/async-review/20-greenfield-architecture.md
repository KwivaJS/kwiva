# 20 — Greenfield Architecture

Status: Phase 20 output. This is the design I would adopt today, independent of
the current implementation. Doc 23 reconciles it with what exists and doc 25
sequences it.

## 1. First principles

1. **Every construct states its guarantee.** Local delivery, at-least-once,
   best-effort after-response, and exactly-once are never implied by a name.
2. **Local by default, durable by declaration.** Domain events are in-process;
   integration events are persisted. A flag (or separate method) makes the
   difference explicit.
3. **Durability lives in the database the app already has.** No broker in v1.
4. **Events are contracts, jobs are execution, workflows are orchestration.**
   No shared mega-engine; only shared metadata and primitives.
5. **Engines are sealed behind adapter packages.** OpenWorkflow and pg-boss
   stay replaceable.
6. **Execution context is data, captured at the boundary.** Tenant, actor and
   trace never come from stale globals at delivery time.
7. **At-least-once is the honest default.** Exactly-once is delivered as
   at-least-once plus idempotent consumption.

## 2. Package graph

No new package is required.

```mermaid
graph TD
  core["@kwivajs/core<br/>execution metadata · transaction ALS · after-response · errors · backoff"]
  events["@kwivajs/events<br/>event contracts · envelope · local bus · listeners · outbox/inbox contracts"]
  jobs["@kwivajs/jobs<br/>job contracts · queue contract · worker · scheduler · outbox relay · failure store"]
  pgboss["@kwivajs/jobs-pg-boss<br/>durable queue adapter"]
  workflows["@kwivajs/workflows<br/>OpenWorkflow adapter · version registry · event bridge · compensation helper"]
  data["@kwivajs/data<br/>SQL outbox/inbox stores · migrations"]
  http["@kwivajs/http<br/>realtime bridge"]
  cli["@kwivajs/cli<br/>workers · inspector"]
  testing["@kwivajs/testing<br/>fakes · boot harness"]

  events --> core
  jobs --> core
  workflows --> core
  pgboss --> jobs
  data --> core
  http --> core
  http --> events
  http --> data
  cli --> events
  cli --> jobs
  cli --> workflows
  testing --> events
  testing --> jobs
  testing --> workflows
  jobs -. "injected outbox source" .-> events
  workflows -. "event bridge via injected handlers" .-> events
```

## 3. Shared execution model (in `@kwivajs/core`)

```ts
interface ExecutionMetadata {
  tenantId?: string;
  actor?: { id: string; type: "user" | "service" | "system" };
  correlationId?: string;
  causationId?: string;
  traceId?: string;
  requestId?: string;
}
```

- Captured synchronously at the boundary from auth/request context.
- Serialized with the event/job/run; never re-resolved later.
- Treated as untrusted data by consumers: re-authorize before acting.
- One `captureExecutionMetadata()` helper, one `withExecutionMetadata()`
  scope, one error taxonomy (`RetryableError`, `PermanentError`,
  `CancelledError`, `ValidationError`), one backoff function, one
  idempotency-key derivation helper.

## 4. Event architecture

### 4.1 Contract

```ts
const OrderPlaced = defineEvent({
  name: "order.placed",
  version: 1,
  schema: orderPlacedSchema,
  delivery: "durable", // "local" (default) | "durable"
  afterCommit: true, // only meaningful for local delivery
  broadcast: (e) => `orders.${e.orderId}`,
});
```

### 4.2 Envelope

```ts
interface EventEnvelope<T> {
  id: string;
  name: string;
  version: number;
  kind: "domain" | "integration" | "application";
  occurredAt: string;
  publishedAt?: string;
  source: string;
  tenantId?: string;
  actor?: Actor;
  correlationId?: string;
  causationId?: string;
  traceId?: string;
  attempt: number;
  payload: T;
}
```

### 4.3 Delivery paths

| API                         | Guarantee                                                                                                      |
| --------------------------- | -------------------------------------------------------------------------------------------------------------- |
| `emit(event, payload)`      | Local, awaited. Listeners run; first failure surfaces                                                          |
| `emitAsync(event, payload)` | Local, after-response / microtask. Best effort, documented                                                     |
| `publish(event, payload)`   | Integration: writes the envelope to the outbox inside the caller's transaction; a relay delivers at-least-once |
| `emitUntil`                 | Local first-response                                                                                           |
| `bus.defer(fn)`             | Buffered local, discard on failure                                                                             |

`afterCommit` for local events uses core's transaction ALS (not a separate
hook). If no transaction is open, delivery is immediate and documented. For
integration events the outbox is the mechanism, not an after-commit callback.

### 4.4 Listener model

```ts
defineListener({
  on: OrderPlaced,
  queue: { name: "mail", tries: 5, backoff: "exponential" },
  idempotency: "event",        // inbox dedupe by envelope id
  handle: async (envelope, ctx) => { ... },
});
```

- Local listeners: one per event, isolated failure reporting, optional
  sequential mode when order matters.
- Queued listeners: enqueued as durable jobs carrying the envelope; retries are
  job retries; inbox dedupe makes redelivery safe.
- Timeout and abort signal come from the job/workflow context.

### 4.5 Outbox and inbox

```
event_outbox(id, name, version, kind, tenant_id, envelope_json,
             status, attempts, available_at, last_error, created_at, delivered_at)
event_inbox(consumer, event_id, status, attempts, last_error, processed_at)
  UNIQUE(consumer, event_id)
```

- Append is in the business transaction.
- Relay = a scheduled durable job: `pending/available` → invoke local listeners
  or send to the queue → mark delivered; failures back off and eventually go to
  a dead-letter status. Per-aggregate ordering via a partition key.
- Inbox insert-on-consume; duplicates skip; processed marked with the
  consumer's own transaction where possible.
- No exactly-once claim anywhere.

### 4.6 Versioning

Registry keyed `name@version`; additive-only within a version; upcasters at
consume; unknown versions fail into the inbox dead-letter, never a handler;
replay is an explicit admin operation.

## 5. Job architecture

### 5.1 Contract

```ts
const SendReceipt = defineJob({
  name: "mail.send-receipt",
  version: 1,
  input: receiptSchema,
  queue: "mail",
  retries: { max: 5, backoff: "exponential", jitter: true, retryOn: isTransient },
  timeoutMs: 30_000,
  concurrencyKey: (input) => `tenant:${input.tenantId}`,
  idempotencyKey: (input) => `receipt:${input.orderId}`,
  handler: async (input, ctx) => { ... },
});
```

`JobContext`: `id`, `name`, `version`, `queue`, `attempt`, `maxAttempts`,
`tenantId`, `actor`, `correlationId`, `traceId`, `signal`, `deadlineAt`,
`logger`, `idempotencyKey`.

### 5.2 Queue contract (async-first, capability-aware)

```ts
interface QueueBackend {
  capabilities(): {
    delayed: boolean;
    leases: boolean;
    retries: boolean;
    priorities: boolean;
  };
  enqueue(record: NewJobRecord): Promise<JobRecord>;
  reserve(request: ReserveRequest): Promise<JobRecord[]>;
  extend(id: string, leaseMs: number): Promise<void>;
  complete(id: string): Promise<void>;
  retry(id: string, delayMs: number, error?: SerializedError): Promise<void>;
  fail(id: string, error: SerializedError): Promise<void>;
  release(id: string): Promise<void>;
  get(id: string): Promise<JobRecord | undefined>;
  stats(queue?: string): Promise<QueueStats>;
  start(): Promise<void>;
  stop(): Promise<void>;
  health(): Promise<boolean>;
}
```

No synchronous `enqueue` hiding I/O. No `void`-over-promise trick.

### 5.3 Job state machine

```mermaid
stateDiagram-v2
  [*] --> pending
  pending --> reserved: reserve (lease)
  reserved --> running: worker starts
  running --> completed: complete
  running --> pending: retry(delay)
  running --> failed: fail
  failed --> dead_letter: retries exhausted
  failed --> pending: manual retry
  reserved --> pending: lease expired
  pending --> cancelled: cancel
  running --> cancelled: abort + release
  completed --> [*]
  dead_letter --> [*]
```

### 5.4 Worker

- Reserve leases from the backend; extend while running (heartbeat < lease/2).
- Bounded concurrency per worker and per queue; a global distributed limit is
  a backend feature when needed.
- Per-attempt deadline with `AbortSignal`; cooperative cancellation, forced
  settlement after a grace period.
- Settlement always in `finally`; attempts persisted by the backend.
- Graceful shutdown: stop reserving, abort or let finish within a deadline,
  release the rest.
- Fencing token on completion where the backend supports it.

### 5.5 Scheduler

- Code-defined tasks + a persisted `scheduler_runs(task, last_run_at)` table.
- A single scheduler leader via a Postgres advisory lock or a lease row.
- `isDue` with minute precision **plus** last-run dedupe.
- Missed-run policy: skip (default) or catch up one run.
- Overlap exclusion is distributed via the backend, not a process-local Set.

### 5.6 Failure store

Database-backed failed jobs with input (optionally encrypted), error, stack,
attempts, timestamps, tenant; retry/prune/clear are operational commands with
permissions and audit.

## 6. Workflow architecture

Keep OpenWorkflow for v1.

```ts
const TicketEscalation = defineWorkflow(
  {
    name: "ticket.escalation",
    version: "2",
    schema: escalationInput,
    retryPolicy: { maximumAttempts: 3 },
    concurrencyKey: (input) => `tenant:${input.tenantId}`,
  },
  async ({ input, step, run }) => {
    const ticket = await step.run("load", () => loadTicket(input.ticketId));
    await step.emit("ticket.escalated", { ticketId: ticket.id }); // memoized + outbox-safe
    const approval = await step.waitForSignal({
      name: "approval",
      signal: `ticket:${ticket.id}`,
    });
    await step.run("apply", () => applyEscalation(ticket, approval));
  }
);
```

Additions over today:

- **Version registry**: a run stores its version; the worker selects the
  matching implementation; old versions stay registered until drained.
- **Event bridge**: event-triggered runs with `idempotencyKey = envelope.id`;
  `step.emit` publishes through the outbox.
- **Compensation helper**: register compensations alongside steps, run in
  reverse on failure, each compensation is a durable step.
- **Tenant/actor/trace** in run context.
- **Concurrency keys** where the engine supports them.
- **Inspection**: list/get runs and steps through the CLI.

Do not build a workflow DSL. Do not reimplement the engine.

## 7. Persistence model

| Table                   | Owner                               | Purpose                                |
| ----------------------- | ----------------------------------- | -------------------------------------- |
| `event_outbox`          | `@kwivajs/data` (migration)         | Reliable integration-event publication |
| `event_inbox`           | `@kwivajs/data`                     | Consumer dedupe                        |
| `jobs` / pg-boss schema | pg-boss                             | Durable job records                    |
| `failed_jobs`           | `@kwivajs/jobs` store contract      | Failure inspection                     |
| `scheduler_runs`        | `@kwivajs/jobs`                     | Distributed scheduler state            |
| `scheduler_locks`       | `@kwivajs/jobs`                     | Leader election                        |
| OpenWorkflow tables     | `@kwivajs/workflows` (engine-owned) | Run and step history                   |

## 8. Failure and recovery flows

- **Crash after commit, before relay**: outbox row survives; relay publishes.
- **Crash during handler**: lease expires; another worker reserves; handler
  must be idempotent; fencing token prevents stale completion.
- **Crash during workflow step**: replay; incomplete step retried; side effect
  may duplicate.
- **Relay failure**: backoff then dead-letter; alertable.
- **Backend outage**: worker backs off, does not lose reserved work until the
  lease expires; dispatch fails loudly.
- **Duplicate event**: inbox skips.
- **Rollback**: outbox row rolls back with the business write; local
  after-commit callbacks are discarded by core's rollback flush.

## 9. Trade-offs

| Decision                        | Benefit                          | Cost                                         |
| ------------------------------- | -------------------------------- | -------------------------------------------- |
| Keep OpenWorkflow               | Real durability now              | Engine coupling, PGLite mirror, upgrade risk |
| pg-boss as the durable queue    | Proven Postgres queue, less code | Opaque semantics, adapter maintenance        |
| Outbox in events, relay in jobs | Correct ownership, acyclic       | Needs injected relay seam                    |
| No broker in v1                 | Operationally simple             | Throughput ceiling, polling latency          |
| Metadata in core                | One model everywhere             | Core grows slightly                          |
| At-least-once + inbox           | Honest, achievable               | Requires idempotent consumers                |
| No workflow DSL                 | Ordinary TypeScript              | Less static structure                        |

## 10. Explicit non-goals for v1

Exactly-once execution, a distributed rate limiter beyond the database,
workflow compensation as a full saga engine, event sourcing as the app's source
of truth, multi-region queueing, Kafka-style consumer groups, and a custom
durable workflow engine.
