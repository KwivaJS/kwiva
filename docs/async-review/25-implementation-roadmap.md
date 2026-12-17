# 25 — Implementation Roadmap

Status: Phase 21 output. Ordered by dependency and correctness impact, not by
feature appeal. Every task references the findings register (doc 22).

Legend: **P0** production-blocking, **P1** required for a credible v1,
**P2** hardening, **P3** deferred.

## Phase A — Foundations (P0)

### A1. Shared execution metadata in core

- **Objective**: one context model for tenant, actor, correlation, causation and trace.
- **Existing problem**: no background execution record carries any of it (H-12, H-19, H-23, CRIT-6).
- **Proposed change**: add `ExecutionMetadata`, `captureExecutionMetadata()`, `withExecutionMetadata()` and `SerializedError` to `@kwivajs/core`.
- **Affected packages**: core, then all.
- **Relevant source**: `packages/core/src/context/*`, `auth/*`.
- **Prerequisites**: none.
- **Implementation**: ALS scope consistent with the transaction scope; capture from request/auth context at boundaries; serialize explicitly.
- **Required tests**: capture inside a request; propagation into a nested scope; absent context yields undefined fields; no cross-request leakage under concurrency.
- **Performance validation**: metadata capture must stay sub-microsecond.
- **Acceptance**: every event/job/run record can carry the metadata with no import cycle.
- **Risk**: low.
- **Breaking**: additive.

### A2. Event envelope, codec and version registry (CRIT-2)

- **Objective**: give events identity, metadata, version and a wire format.
- **Existing problem**: bare payloads; no dedupe/replay/versioning (H-1, H-4, M-1).
- **Change**: `EventEnvelope<T>`, JSON codec, `name@version` registry, upcasters, `kind`.
- **Packages**: events, core.
- **Source**: `packages/events/src/event/define-event.ts`, `bus/define-event-bus.ts`.
- **Prerequisites**: A1.
- **Implementation**: envelope created synchronously at publication; registry rejects duplicate `name@version`; unknown version → dead-letter hook.
- **Tests**: round-trip; upcast chain; duplicate registration throws; unknown version never reaches a handler.
- **Performance**: envelope creation + JSON round-trip benchmarked at 1 KB and 100 KB payloads.
- **Acceptance**: listeners receive the envelope; existing payload-first handlers get a compatibility adapter.
- **Risk**: medium (API surface).
- **Breaking**: yes, listener signature.

### A3. Transaction-aware publication on core ALS (CRIT-3)

- **Objective**: make `afterCommit` honest.
- **Existing problem**: a separate hook is never installed; events deliver immediately (H-1, M-27).
- **Change**: use `currentTransaction()` / `onTransactionCommit()` from core; remove `bus/transaction.ts`; document the no-transaction fallback.
- **Packages**: events, core.
- **Prerequisites**: A1.
- **Tests**: commit delivers, rollback drops, savepoint adoption, no transaction delivers immediately and logs.
- **Acceptance**: no code path can silently claim after-commit without a scope.
- **Risk**: low. **Breaking**: yes for code that installed the old hook.

## Phase B — Reliable events (P0/P1)

### B1. Event outbox contract and SQL store (H-4)

- **Objective**: reliable integration-event publication.
- **Existing problem**: the only outbox is job-shaped and memory-backed.
- **Change**: `EventOutboxStore` in events; `event_outbox` migration and store in data; `publish()` writes in the caller's transaction.
- **Packages**: events, data.
- **Prerequisites**: A2, A3.
- **Implementation**: status, attempts, availableAt, lastError, tenant, partition key; index on `(status, available_at)`.
- **Tests**: rollback leaves no row; concurrent relays do not double-deliver without dedupe; ordering per partition.
- **Performance**: insert cost and relay batch throughput.
- **Acceptance**: a committed event always has a row and a crashed relay can resume.
- **Risk**: medium. **Breaking**: additive.

### B2. Outbox relay as a durable job (H-4)

- **Objective**: publish pending events.
- **Change**: relay loop implemented as a job/task, injectable into jobs without an events→jobs edge; retry with backoff; dead-letter after max attempts.
- **Packages**: jobs, events (contracts only).
- **Prerequisites**: B1, C1.
- **Tests**: crash between publish and mark → duplicate, not loss; poison row goes to dead-letter; lag metric.
- **Acceptance**: relay lag observable and bounded.
- **Risk**: medium.

### B3. Inbox and idempotent consumers (H-4)

- **Objective**: make at-least-once safe.
- **Change**: `event_inbox` with `(consumer, event_id)` unique; listener `idempotency: "event"`.
- **Packages**: events, data.
- **Tests**: duplicate delivery processes once; failed record retries; replay resets deliberately.
- **Acceptance**: redelivery is a no-op for a completed consumer.
- **Risk**: medium.

### B4. Listener isolation, sequential mode and queue bridge (H-1, H-2, H-3, H-28)

- **Change**: aggregate all failures; `dispatch: "sequential"`; abort signal/deadline; boot wiring of the listener queue driver; validate before pattern listeners (M-29).
- **Packages**: events, cli/testing wiring.
- **Tests**: two failing listeners both reported; hung listener aborts; queued listener becomes a durable job.
- **Acceptance**: no listener failure is silently dropped.
- **Risk**: low-medium.

## Phase C — Durable jobs (P0/P1)

### C1. Async queue backend contract and capabilities (H-5)

- **Objective**: an honest durable contract.
- **Existing problem**: synchronous `enqueue` cannot surface I/O failures; the mirror hides them.
- **Change**: `QueueBackend` from doc 20 §5.2; adapt the memory engine and pg-boss; capability descriptor.
- **Packages**: jobs, jobs-pg-boss.
- **Source**: `queue/engine.ts`, `queue/durable.ts`, `jobs-pg-boss/src/mirror.ts`.
- **Tests**: enqueue rejection surfaces; capability matrix; no `void`-over-promise.
- **Acceptance**: dispatch reports backend failure to the caller.
- **Risk**: high (widely used API). **Breaking**: yes.

### C2. Lease/heartbeat worker with abort (CRIT-5, H-6, H-7)

- **Change**: reserve via the backend, heartbeat, `AbortSignal`, settlement in `finally`, fencing token, shutdown deadline.
- **Packages**: jobs.
- **Source**: `worker/worker.ts`, `worker/settlement.ts`, `worker/run-attempt.ts`.
- **Prerequisites**: C1, A1.
- **Tests**: kill one process mid-job → the other completes it; lease expiry with a live worker does not double-complete; abort observed; shutdown bounded.
- **Performance**: reserve loop vs poll loop (PERF-02).
- **Acceptance**: multi-process workers are safe; no duplicate completion with fencing.
- **Risk**: high. **Breaking**: worker internals.

### C3. Persisted attempts and failure store (H-6, H-8, H-11)

- **Change**: attempt transitions via the backend; database `failed_jobs` with stack/cause; retry/prune/clear audited.
- **Packages**: jobs, jobs-pg-boss.
- **Tests**: crash mid-retry resumes the correct attempt; failed jobs survive restart; tenant scoping.
- **Acceptance**: operational state is reconstructible from storage.
- **Risk**: medium.

### C4. Distributed scheduler (H-9)

- **Change**: leader lock, `scheduler_runs(task, last_run_at)`, distributed overlap exclusion, skip/catch-up policy.
- **Packages**: jobs.
- **Tests**: two instances → one run per minute; missed minute policy; DST boundary.
- **Acceptance**: no duplicate scheduled runs across processes.
- **Risk**: medium.

### C5. Idempotency keys and error classification (H-10)

- **Change**: `idempotencyKey` on the definition and in `JobContext`; `RetryableError`/`PermanentError`/`CancelledError`; `retryOn` predicate; serialized error with stack.
- **Packages**: jobs, core.
- **Tests**: duplicate dispatch dedupes; permanent error not retried; cancellation does not retry.
- **Acceptance**: retry policy is explicit and testable.
- **Risk**: low-medium.

### C6. Distributed concurrency and throttling (M-8, H-9)

- **Change**: per-key concurrency and fixed/sliding window counters in the backend; per-queue pools.
- **Packages**: jobs.
- **Tests**: shared limit across two workers; fairness; starvation.
- **Acceptance**: configured limit equals effective limit across workers.
- **Risk**: medium. **P2** unless a customer needs it.

## Phase D — Workflows (P1/P2)

### D1. Version registry and drain policy (H-17)

- **Change**: `[name, version]` registry; runs execute their stored version; retirement check; docs.
- **Packages**: workflows.
- **Tests**: a run started on v1 completes on v1 after v2 deploys.
- **Acceptance**: no in-flight run replays against a different implementation.
- **Risk**: medium.

### D2. Event bridge and `step.emit` (H-14, H-18)

- **Change**: `triggerOn` mounted through the bus; `idempotencyKey = envelope.id`; `step.emit` writes through the outbox and is memoized.
- **Packages**: workflows, events, cli wiring.
- **Tests**: one run per event even on redelivery; replay emits once; no event on rolled-back step.
- **Acceptance**: workflow↔event integration has the same guarantees as the outbox.
- **Risk**: medium.

### D3. Compensation helper (M-17)

- **Change**: `useCompensation(step)` with reverse-order durable compensations and a failure record.
- **Packages**: workflows.
- **Tests**: reverse order; a failing compensation is recorded; manual retry.
- **Acceptance**: partial failures leave an inspectable compensation state.
- **Risk**: low-medium.

### D4. Tenant/trace context and inspection (H-17, H-23, M-34)

- **Change**: metadata in run context; `workflows:inspect <id>` listing runs and steps with tenant filtering.
- **Packages**: workflows, cli.
- **Tests**: cross-tenant inspection denied.
- **Acceptance**: an operator can see a run's history without SQL.
- **Risk**: low.

### D5. PGLite contract suite pinned to the engine version (H-15)

- **Change**: full lifecycle tests against PGLite; engine version assertion; upgrade checklist.
- **Packages**: workflows.
- **Tests**: sleep, signal, cancel, retry, restart, parallel steps, large history.
- **Acceptance**: an engine upgrade fails loudly in CI, not in production.
- **Risk**: low.

## Phase E — Observability and hardening (P2)

- **E1. Trace propagation + OTel bridge** (H-23): one trace across HTTP → event → job → step; tests with an in-memory exporter.
- **E2. Metrics, health and inspector** (M-33, M-34): queue age/depth, job latency, relay lag, worker health, `queue:inspect`.
- **E3. Fault-injection suite** (H-27): the 13 scenarios of doc 18 §4 as automated tests.
- **E4. Performance regression gate** (PERF-04): run the doc 17 scripts in CI with budgets for dispatch, due-scan and workflow throughput.

## Phase F — Deferred (P3)

Exactly-once execution, a full saga engine, an external broker, distributed rate limiting beyond database counters, a workflow DSL, a custom durable engine, event sourcing as the app's source of truth.

## Sequencing rationale

- A1→A2/A3 unlocks events and metadata for everything else.
- C1→C2 is the largest correctness win for jobs and must precede B2/D2.
- D1 can proceed in parallel with C.
- E3 gates every phase: no phase is "done" without its fault-injection cases.
