# 22 — Findings Register

Status: Phase 21 output. Canonical list of findings raised across this docset.
IDs are stable across documents; a few numbers were consolidated and are noted
where that happened. Severity: CRITICAL, HIGH, MEDIUM, LOW, OPPORTUNITY;
POSITIVE entries record strengths to preserve.

## 0. Summary

| Severity               | Count |
| ---------------------- | ----- |
| CRITICAL               | 6     |
| HIGH                   | 43    |
| MEDIUM                 | 38    |
| LOW                    | 9     |
| OPPORTUNITY / POSITIVE | 12    |

Root causes behind most findings:

1. The system is **memory-first**; durability is an optional adapter.
2. There is **no execution envelope**, so context, ids and versions cannot travel.
3. **Coordination** (leases, locks, rate limits, unique keys) is process-local.
4. **Guarantees are implicit** in API names rather than declared and tested.

## 1. CRITICAL

### CRIT-1 / EV-01 + EV-20 — Events are delivered in-transaction and lost on crash

- **Package**: `@kwivajs/events`.
- **Source**: `event/define-event.ts:171-174`; `bus/define-event-bus.ts:245-283`.
- **Verified evidence**: `emit` calls listeners directly; nothing buffers per transaction; no event store exists.
- **Current**: a listener runs inside the caller's transaction; a rollback does not undo it; a crash after COMMIT loses the event.
- **Expected**: integration events are appended to an outbox in the same transaction and delivered after commit, at-least-once.
- **Why it matters**: data can be inconsistent (mail sent for a rolled-back order) and events can vanish.
- **Change**: event outbox + `publish` API; local events keep a documented afterCommit path through core ALS.
- **Benefit**: no lost events, no phantom events.
- **Risk**: additional write per integration event; handler idempotency required.
- **Dependencies**: envelope (CRIT-2), inbox.
- **Breaking**: yes for code relying on in-transaction listener side effects.
- **Tests**: rollback drops the event; crash after commit replays; duplicate delivery dedupes.

### CRIT-2 / EV-04 + EV-11 + EV-12 + EV-13 + EV-14 — No event envelope: identity, metadata, version, serialization, taxonomy

- **Package**: `@kwivajs/events`.
- **Source**: `event/define-event.ts:74-125`.
- **Evidence**: no fields beyond payload; no codec; no version; no tenant/actor.
- **Current → Expected**: bare payload → `EventEnvelope<T>` as specified in doc 03 §2.
- **Why**: without identity there is no dedupe, replay, audit or cross-process delivery; without version there is no safe evolution.
- **Change**: envelope, codec, `name@version` registry, upcasters, `kind`.
- **Benefit**: enables every reliability feature.
- **Risk**: payload shape migration for listeners.
- **Dependencies**: none; blocks most other event work.
- **Tests**: envelope round-trip; unknown version → dead letter; upcaster chain.

### CRIT-3 / EV-02 + X-14 — `afterCommit` silently delivers immediately; transaction hook never installed

- **Package**: `@kwivajs/events`, app boot.
- **Source**: `bus/transaction.ts:22-26`; repo grep.
- **Evidence**: `runAfterCommit` returns false without a hook and `emit` continues; no host installs the hook.
- **Current → Expected**: immediate delivery → core transaction ALS (or an outbox) with a documented no-transaction fallback.
- **Why**: the flag promises a guarantee it does not provide.
- **Change**: remove the separate hook in favor of `@kwivajs/core` transaction scope; throw or warn when no scope is active if configured strict.
- **Tests**: commit → delivered; rollback → dropped; no transaction → immediate + documented.

### CRIT-4 / JB-01 — Default job queue is in-memory and holds object references

- **Package**: `@kwivajs/jobs`.
- **Source**: `queue/default.ts:6`; `queue/engine.ts:10-56`.
- **Current**: dispatched work disappears on process exit.
- **Expected**: the production default (or boot requirement) is a durable backend; the memory engine is dev/test only.
- **Change**: fail fast in production when no durable backend is configured; rename the memory engine as a test/dev driver.
- **Breaking**: apps relying on silent memory defaults in production.
- **Tests**: boot in production without a backend fails; restart preserves pending jobs.

### CRIT-5 / JB-02 (absorbs JB-20) — Durable acquisition is not wired into the worker

- **Package**: `@kwivajs/jobs`, `@kwivajs/jobs-pg-boss`.
- **Source**: `worker/worker.ts:219-248`; `queue/durable.ts:47-51`; `jobs-pg-boss/src/engine.ts:104-115`; `mirror.ts:232-250`.
- **Evidence**: the worker uses `due()` + an in-process `WeakMap` claim; `lease()` is never called; `hydrate()` is never called outside tests.
- **Current**: one process owns the mirror it enqueued; a crashed worker's jobs are not picked up by another process.
- **Expected**: the worker reserves through `lease()` (or an equivalent `reserve`), extends the lease, and recovers expired leases.
- **Why**: multi-worker safety and crash recovery are the core production promises of a queue.
- **Change**: lease-driven worker loop, heartbeat, fencing token on settle.
- **Dependencies**: queue contract async-first (HIGH-5).
- **Tests**: two processes, kill one mid-job, the other completes it exactly once (with idempotency); lease expiry while the old worker lives.

### CRIT-6 / SEC-01 — No tenant context or isolation anywhere in the execution layer

- **Package**: events, jobs, workflows.
- **Source**: `job/definition.ts:26-33`; `define-event.ts:74-125`; `memory-backend.ts` run/step shapes.
- **Current**: shared workers, queues and tables with no tenant column or check.
- **Expected**: tenant captured in every execution record; stores and admin operations tenant-scoped; cross-tenant access denied and tested.
- **Why**: a framework used for multi-tenant apps can leak or cross-operate on another tenant's work.
- **Change**: tenant in envelope/context/records; scoped queries; permission checks on retry/cancel/inspect.
- **Breaking**: schema additions; admin APIs need authorization.
- **Tests**: tenant A cannot list/retry/cancel/read tenant B's jobs, events or runs.

## 2. HIGH

| ID                                 | Pkg              | Finding                                                                                                  | Evidence                                                                               | Recommended change                                                                     | Tests                                                             |
| ---------------------------------- | ---------------- | -------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- | ----------------------------------------------------------------- |
| H-1 / EV-03 + EV-05 + EV-16        | events           | After-response/queued delivery is fire-and-forget; listener queue driver unwired; dispatch mode implicit | `core/async/after-response.ts:33-46`; `listener/queue-driver.ts`; `retry.ts`           | Wire queue driver at boot; declare delivery mode on the event; document best-effort    | after-response failure retained; queued listener survives restart |
| H-2 / EV-06 + EV-15                | events           | Concurrent fan-out; non-first listener failures dropped; priority does not imply order                   | `event/dispatch.ts:21-32`                                                              | Collect all failures (`AggregateError`) and log; offer sequential mode                 | two failing listeners both reported                               |
| H-3 / EV-07                        | events           | No listener timeout/abort                                                                                | `define-listener.ts`                                                                   | Abort signal + deadline from job/workflow context                                      | hung listener aborts                                              |
| H-4 / EV-21 + EV-22 + EV-23 + X-10 | events/jobs      | Outbox is job-shaped, memory-backed, unscheduled; no inbox/DLQ                                           | `jobs/src/queue/outbox.ts`                                                             | Event outbox in events, SQL store in data, relay job, inbox table, DLQ status          | relay crash replays; inbox dedupes                                |
| H-5 / JB-23 + JB-24 + JB-25        | jobs             | Synchronous queue contract hides I/O errors; mirror/backend inconsistent; no capability descriptor       | `queue/engine.ts:43-56`; `mirror.ts:51-145`; `durable.ts`                              | Async-first `QueueBackend` with capabilities; remove mirror as source of truth         | enqueue rejection surfaces; capability matrix tests               |
| H-6 / JB-03 + JB-21 + JB-28        | jobs             | Retries run in-process, attempts not persisted, no heartbeat                                             | `run-attempt.ts:98-156`; `worker.ts`                                                   | Persist attempt transitions through the backend; heartbeat lease                       | crash mid-retry resumes with correct attempt                      |
| H-7 / JB-04 + JB-27                | jobs             | Timeout abandons; no abort signal; shutdown cannot cancel                                                | `execution.ts:42-58,94-101`                                                            | `AbortSignal`, cooperative cancel, grace period, forced release                        | handler observes abort; no work after grace                       |
| H-8 / JB-05 + JB-34                | jobs             | Failed/unique/throttle/overlap/batch state is in-memory                                                  | `failed/registry.ts`; `queue/unique.ts`; `middleware/builtins.ts`; `batch/registry.ts` | Store contracts + DB implementations; keep memory for tests                            | restart preserves failed jobs and unique keys                     |
| H-9 / JB-07 + JB-39 + JB-40        | jobs             | Scheduler duplicates across instances/ticks; no last-run; process-local rate limits                      | `scheduler.ts`; `parse.ts:138-141`; `builtins.ts`                                      | Leader lock, `scheduler_runs`, distributed throttle/overlap                            | two instances run once per minute; rate limit shared              |
| H-10 / JB-13 + JB-14 + JB-35       | jobs             | No idempotency key/execution identity; no error classification; stack lost                               | `definition.ts`; `run-attempt.ts:141-145`; `failed/registry.ts`                        | `idempotencyKey`, `retryOn`, serialized error with stack/cause                         | duplicate dispatch dedupes; permanent error not retried           |
| H-11 / JB-22 + OBS-02              | jobs             | Queue records lack status/history; operational state lost                                                | `queue/engine.ts:10-23`                                                                | Status, timestamps, error/result, history table                                        | inspector reconstructs state                                      |
| H-12 / JB-29 + X-13                | jobs/events      | No tenant/actor/trace propagation into background work                                                   | `definition.ts:26-33`                                                                  | Shared `ExecutionMetadata` in core                                                     | context round-trips HTTP → job → event                            |
| H-13 / JB-39 + JB-44               | jobs             | No persisted schedule state or delayed-job index beyond backend                                          | `scheduler.ts`                                                                         | `scheduler_runs` + backend `startAfter`                                                | missed-run policy tested                                          |
| H-14 / WF-02 + X-07                | workflows        | No event integration (trigger or emit)                                                                   | ADR-0140 D6                                                                            | Event bridge with idempotency key; `step.emit` via outbox                              | event starts one run; replay emits once                           |
| H-15 / WF-03                       | workflows        | PGLite backend mirrors engine migrations/SQL internals                                                   | `pglite-backend.ts`, `pglite-migrations.ts`, `pglite-sql.ts`                           | Pin engine version; contract test suite; upstream adapter if possible                  | upgrade fails loudly, not silently                                |
| H-16 / WF-08 + X-08                | workflows/jobs   | Step side effects at-least-once; nested step×job retries multiply                                        | `execution.js`; `run-attempt.ts`                                                       | Idempotency helper; link step attempt id as job idempotency key; retry budget guidance | crash after side effect does not double-charge with helper        |
| H-17 / WF-13 + WF-14               | workflows        | No tenant metadata; version selection unverified                                                         | `memory-backend.ts`; `define-workflow.ts`                                              | Context fields; version registry; drain policy                                         | old run resumes on its version                                    |
| H-18 / X-09                        | workflows/events | Workflow-generated events duplicate on replay or are lost after commit                                   | replay model + in-process bus                                                          | `step.emit` through outbox                                                             | replay emits once                                                 |
| H-19 / SEC-02                      | all              | No actor identity for background execution                                                               | context shapes                                                                         | actor in metadata; re-authorize on use                                                 | audit shows initiator                                             |
| H-20 / SEC-03                      | jobs             | Durable jobs execute without a mandatory schema                                                          | `validation.ts`; `mirror.ts`                                                           | Require schema for durable queues                                                      | invalid payload rejected before handler                           |
| H-21 / SEC-04                      | jobs             | Queue envelopes unauthenticated                                                                          | `mirror.ts:104-120`                                                                    | HMAC envelope; least-privilege DB roles                                                | tampered row rejected                                             |
| H-22 / SEC-05                      | workflows        | Workflow payloads/signals plaintext and unauthenticated                                                  | `runtime.ts:224-234`                                                                   | Encrypt sensitive fields; authenticate signals                                         | forged signal rejected                                            |
| H-23 / OBS-01                      | all              | No trace/correlation context across boundaries                                                           | context shapes                                                                         | Trace propagation via metadata; OTel bridge                                            | one trace spans HTTP → event → job → step                         |
| H-24 / OBS-03                      | events           | No event delivery observability                                                                          | events package                                                                         | Outbox/inbox status metrics and inspector                                              | pending/failed counts visible                                     |
| H-25 / PERF-01                     | jobs             | `due()` scans+sorts the whole backlog each poll (18.8 ms at 100k)                                        | `queue/engine.ts:98-111`; `bench/backlog.ts`                                           | Indexed due-heap / backend reservation instead of full scan                            | p95 stays flat at 1M                                              |
| H-26 / PERF-02                     | jobs             | Worker throughput poll-bound (654 noop/s)                                                                | `bench/async-bench.ts`                                                                 | Lease-driven reserve loop / push                                                       | throughput scales with concurrency                                |
| H-27 / TEST-01 + TEST-02 + TEST-03 | all              | No crash/restart, real Postgres or cross-process tests                                                   | test inventory                                                                         | Fault-injection suite (doc 18 §4)                                                      | all scenarios pass                                                |
| H-28 / X-01                        | events/jobs      | Listener queue bridge unwired and metadata-free                                                          | `queue-driver.ts`                                                                      | Boot wiring + envelope propagation                                                     | queued listener receives envelope                                 |

## 3. MEDIUM

| ID                                  | Pkg              | Finding                                                              | Evidence                              |
| ----------------------------------- | ---------------- | -------------------------------------------------------------------- | ------------------------------------- |
| M-1 / EV-08 + SEC-07                | events           | Catalog name collision silently overwrites                           | `define-event-bus.ts:181-188`         |
| M-2 / EV-09                         | events           | Pattern listeners miss direct `emit`                                 | ADR-0132 consequences                 |
| M-3 / EV-17                         | events           | No recursion depth guard                                             | `emit`                                |
| M-4 / EV-18                         | events           | Subscriptions process-local; no consumer groups                      | `subscribers.ts`                      |
| M-5 / EV-24                         | events           | No tenant column in outbox/consumer model                            | `OutboxRecord`                        |
| M-6 / JB-08                         | jobs             | Context lacks max attempts, deadline, signal, idempotency            | `definition.ts:26-33`                 |
| M-7 / JB-09 + JB-17                 | jobs             | Chains/batches are inline, not queued orchestration                  | `orchestration/*`                     |
| M-8 / JB-15 + JB-41 + JB-42 + JB-43 | jobs             | No per-job/queue/tenant concurrency; priority starvation             | `worker.ts`; `engine.ts`              |
| M-9 / JB-16                         | jobs             | No bulk dispatch                                                     | `dispatch.ts`                         |
| M-10 / JB-18                        | jobs             | No job versioning                                                    | envelope                              |
| M-11 / JB-30                        | jobs             | CPU-bound handlers block concurrency                                 | shared event loop                     |
| M-12 / JB-31                        | jobs             | Shutdown has no deadline                                             | `worker.ts:289-300`                   |
| M-13 / JB-32                        | jobs             | No circuit breaker for backend outages                               | poll loop                             |
| M-14 / JB-36 + JB-37                | jobs             | No queue/global retry policy; no pending-job cancellation            | public API                            |
| M-15 / JB-38                        | jobs             | Backoff implementation good but duplicated by event retry helper     | `execution.ts`; `listener/retry.ts`   |
| M-16 / WF-05 + WF-10 + WF-14        | workflows        | Version is a string with no migration/selection policy               | `define-workflow.ts`                  |
| M-17 / WF-06 + WF-16                | workflows        | No compensation/saga support                                         | `define-workflow.ts`                  |
| M-18 / WF-07                        | workflows        | Worker lifecycle manual and split across commands                    | `runtime.ts`; CLI                     |
| M-19 / WF-09                        | workflows        | Schema forwarded as `unknown`; typing stops at spec cast             | `adapter.ts:64-73`                    |
| M-20 / WF-11 + WF-12                | workflows        | No concurrency key or first-class idempotency/deadline options       | `define-workflow.ts`                  |
| M-21 / WF-15                        | workflows        | Duplicate execution during lease overlap                             | lease model                           |
| M-22 / WF-17                        | workflows        | No run/step retention policy                                         | config                                |
| M-23 / WF-18                        | workflows        | Postgres claim behavior unverified by Kwiva tests                    | ADR-0140                              |
| M-24 / X-02                         | all              | Asymmetric package semantics under uniform names                     | package sources                       |
| M-25 / X-03                         | all              | Multi-tenancy absent                                                 | context shapes                        |
| M-26 / X-11                         | jobs/workflows   | Two independent schedulers with different guarantees                 | both packages                         |
| M-27 / X-15 + X-16                  | http/core        | After-response work not durable; request cancellation not propagated | `after-response.ts`; HTTP pipeline    |
| M-28 / X-17                         | jobs/workflows   | No scoped DI for background units                                    | `definition.ts`; `define-workflow.ts` |
| M-29 / SEC-06                       | events           | Pattern listeners see payload before validation                      | `define-event-bus.ts:265-271`         |
| M-30 / SEC-08                       | jobs             | Failed inputs retained in memory indefinitely                        | `failed/registry.ts`                  |
| M-31 / SEC-09                       | all              | No audit trail for admin operations                                  | CLI/workflow client                   |
| M-32 / SEC-10                       | events/workflows | No replay protection for events/signals                              | no ids/inbox                          |
| M-33 / OBS-04 + OBS-05 + OBS-07     | jobs             | Snapshot metrics only; no health endpoint; job events process-local  | `queue/metrics.ts`; `job-events.ts`   |
| M-34 / OBS-06                       | workflows        | No inspection command                                                | CLI workflows                         |
| M-35 / PERF-03                      | workflows        | ~1 s latency floor per idle poll                                     | engine `worker.js:132`; measured      |
| M-36 / PERF-04                      | all              | No serialization/DB/backend benchmarks                               | audit scope                           |
| M-37 / TEST-04 + TEST-05 + TEST-06  | all              | No type-level, security or performance tests                         | test inventory                        |
| M-38 / X-18                         | events           | Lazy bus creation is a hidden global side effect                     | `bus/install.ts:49-51`                |

## 4. LOW

| ID            | Pkg          | Finding                                                                         |
| ------------- | ------------ | ------------------------------------------------------------------------------- |
| L-1 / JB-12   | jobs         | Encryption cipher is process-global; no key rotation                            |
| L-2 / JB-26   | jobs-pg-boss | Envelope validation before mirror mutation is good but type-unsafe casts remain |
| L-3 / JB-44   | jobs         | Durable delayed index only as good as the backend                               |
| L-4 / EV-25   | events       | `defer()` is useful but in-process only                                         |
| L-5 / WF-12   | workflows    | `idempotencyKey`/`deadlineAt` only via pass-through options                     |
| L-6 / M-18    | workflows    | Worker startup message reports config instead of effective concurrency          |
| L-7 / M-32    | events       | Recursive emit has no guard (same as M-3; retained for dependency tracking)     |
| L-8 / X-18    | events       | Global singletons complicate multi-app embedding                                |
| L-9 / TEST-06 | all          | Benchmarks are ad hoc in docs, not a CI gate                                    |

## 5. OPPORTUNITY / POSITIVE

| ID             | Pkg       | Strength to preserve                                               |
| -------------- | --------- | ------------------------------------------------------------------ |
| P-1 / EV-19    | events    | Priority, once, wildcards, fakes, defer                            |
| P-2 / EV-25    | events    | `defer` discard-on-failure semantics                               |
| P-3 / JB-19    | jobs      | Typed input, per-attempt validation, middleware, hooks, encryption |
| P-4 / JB-33    | jobs      | Clean poll loop, idle backoff, settlement, 154 tests               |
| P-5 / JB-45    | jobs      | Pure testable cron evaluation                                      |
| P-6 / WF-01    | workflows | Real durable engine with replay, leases, signals                   |
| P-7 / WF-19    | workflows | Durable waits are persisted                                        |
| P-8 / SEC-11   | jobs      | No dynamic code execution from payloads                            |
| P-9 / SEC-12   | jobs      | Sound AES-GCM envelope                                             |
| P-10 / OBS-08  | all       | Consistent structured logging                                      |
| P-11 / X-12    | all       | Acyclic package graph and sealed engines                           |
| P-12 / TEST-07 | workflows | PGLite restart/signal test                                         |

## 6. Dependency ordering

1. Envelope (CRIT-2) → tenancy (CRIT-6), tracing (H-23), inbox, versioning.
2. Core transaction scope (CRIT-3) → outbox (H-4).
3. Async queue contract (H-5) → lease worker (CRIT-5) → persisted retries (H-6) → distributed scheduler (H-9).
4. Workflow version registry (H-17) → event bridge (H-14) → step emit (H-18) → compensation (M-17).
5. Fault-injection suite (H-27) gates every step.
