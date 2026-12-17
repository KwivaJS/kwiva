# 18 — Testing and Fault Tolerance

Status: Phase 18 output. Test counts are from runs on 2026-12-10/11.

## 1. Existing test inventory

| Package                           | Files    | Tests                     | Result          |
| --------------------------------- | -------- | ------------------------- | --------------- |
| `@kwivajs/events`                 | 8        | 66                        | pass            |
| `@kwivajs/jobs`                   | 18       | 154                       | pass            |
| `@kwivajs/jobs-pg-boss`           | 2        | 14                        | pass            |
| `@kwivajs/workflows`              | 3        | 15                        | pass            |
| Examples (`todo-app`, `helpdesk`) | 13 files | run by the workspace gate | pass at last CI |

Categories found:

- **Unit tests**: all four packages.
- **Integration tests**: example app tests (`examples/helpdesk-app/test/workflows-durable.test.ts` runs the workflow engine against **PGLite**: migrations, SQL adapter, transactions, sleeps, signals and idempotency, including a runtime restart). This is the strongest durability test in the repo.
- **End-to-end tests**: example app HTTP/pages/mail tests.
- **Type-level tests**: none for these packages (no `*.test-d.ts`).
- **Database tests**: PGLite workflow example only; no Postgres workflow backend test; pg-boss tests use a fake boss.
- **Queue/worker tests**: extensive in `packages/jobs/src/worker.test.ts`, `worker-upgrades.test.ts`, `queue/durable.test.ts`.
- **Concurrency tests**: two workers sharing one engine in-process; overlap/throttle contention; no cross-process test.
- **Performance tests**: none committed for these packages (the root `bench/` is app-level).
- **Security tests**: none.
- **Crash-recovery tests**: workflow PGLite restart test only; none for jobs or events.

## 2. Do the tests verify real guarantees?

Mechanically, yes: dispatch, retries, settlement, priority, unique keys, batches,
middleware, scheduler cron evaluation, durable-engine duck typing, pg-boss
mirror behavior with a fake, and workflow replay against PGLite.

But most reliability tests stop at the process boundary. Mock successful paths
and in-memory engines dominate. Nothing tests:

- a crash between COMMIT and event delivery,
- a worker killed after acquisition,
- lease expiry with a live worker,
- duplicate delivery,
- a real Postgres backend for workflows or pg-boss,
- shutdown with active retry sleeps,
- outbox relay failure/retry.

## 3. Coverage matrix

### Events

| Capability                      | Status                   | Evidence                                                  |
| ------------------------------- | ------------------------ | --------------------------------------------------------- |
| Event definition                | Covered                  | `define-event.test.ts`                                    |
| Versioning                      | Missing (feature absent) | —                                                         |
| Validation                      | Covered                  | schema test in `define-event.test.ts`                     |
| Dispatch (`emit`/`emitUntil`)   | Covered                  | `features.test.ts`, `define-event.test.ts`                |
| Listener ordering/priority/once | Covered                  | `bus.test.ts`, `define-listener.test.ts`                  |
| Multiple listeners              | Covered                  | same                                                      |
| Failure propagation             | Partial                  | first-failure only; dropped sibling failures untested     |
| Retries                         | Partial                  | in-process helper only                                    |
| Duplicate delivery              | Missing                  | no dedupe feature                                         |
| Replay                          | Missing                  | no store                                                  |
| Transactional dispatch          | Partial                  | hook tested when manually installed; boot wiring untested |
| Outbox recovery                 | Missing                  | no event outbox                                           |

### Jobs

| Capability        | Status                                                        | Evidence                                                    |
| ----------------- | ------------------------------------------------------------- | ----------------------------------------------------------- |
| Dispatch          | Covered                                                       | `dispatch.test.ts`                                          |
| Queue persistence | Partial                                                       | memory + fake pg-boss; real DB untested                     |
| Worker execution  | Covered                                                       | `worker.test.ts`                                            |
| Concurrency       | Partial                                                       | in-process only                                             |
| Retries/backoff   | Covered                                                       | `worker.test.ts`                                            |
| Timeouts          | Covered for the race; cancellation not tested                 | `worker.test.ts`                                            |
| Cancellation      | Missing (feature absent)                                      | —                                                           |
| Idempotency       | Partial                                                       | unique dispatch dedupe tested; execution idempotency absent |
| Delayed execution | Covered                                                       | `queue.test.ts`, `dispatch.test.ts`                         |
| Scheduling        | Covered for tick evaluation; distributed duplication untested | `scheduler.test.ts`                                         |
| Failure recovery  | Partial                                                       | settlement tested; crash recovery untested                  |
| Worker shutdown   | Partial                                                       | drain tested; no active-job interrupt test                  |

### Workflows

| Capability             | Status                                   | Evidence                                     |
| ---------------------- | ---------------------------------------- | -------------------------------------------- |
| Registration           | Covered                                  | `define-workflow.test.ts`, `runtime.test.ts` |
| Triggering             | Covered                                  | runtime tests                                |
| Sequential steps       | Covered                                  | example workflows + PGLite durable test      |
| Parallel execution     | Partial                                  | engine capability; Kwiva tests not found     |
| Branching              | Partial                                  | app code; no dedicated test                  |
| State persistence      | Covered (PGLite)                         | `workflows-durable.test.ts`                  |
| Step retries           | Engine-tested upstream; Kwiva tests thin |
| Workflow retries       | Not covered                              |
| Durable waits          | Covered (sleep + signal, PGLite)         | `workflows-durable.test.ts`                  |
| Event waits            | Covered for signals                      | same                                         |
| Cancellation           | Not covered in Kwiva tests               |
| Recovery after restart | Covered (PGLite)                         | `workflows-durable.test.ts:79-110`           |
| Compensation           | Missing (feature absent)                 | —                                            |
| Version changes        | Not covered                              | —                                            |

## 4. Fault-injection scenarios (designed, not executed)

| #   | Scenario                         | Injected failure                    | Expected outcome                                        | Current code outcome                                                                             |
| --- | -------------------------------- | ----------------------------------- | ------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| 1   | Crash before execution           | Kill process after dispatch         | Job survives in durable queue and runs once on restart  | Memory: lost. pg-boss: survives, but worker does not hydrate/lease → not recovered automatically |
| 2   | Crash during execution           | Kill worker mid-handler             | Job redelivered after lock expiry; handler idempotent   | pg-boss lock expires; duplicate possible; no heartbeat                                           |
| 3   | Crash after external side effect | Kill after payment call, before ack | At-least-once → duplicate side effect unless idempotent | Same; no idempotency guard                                                                       |
| 4   | Commit then publication failure  | Throw in after-commit callback      | Event retried or outboxed, never lost                   | Logged and lost; event hook not installed                                                        |
| 5   | Duplicate message delivery       | Deliver the same record twice       | Consumer dedupes by event id                            | No ids, no inbox → handled twice                                                                 |
| 6   | Worker death after reservation   | Kill after claim                    | Lease expires, another worker completes                 | In-process claim dies with process; durable path not wired                                       |
| 7   | Lock expiration during execution | Slow handler past `lockMs`          | Fencing token prevents concurrent commit                | No heartbeat/fencing → duplicate execution                                                       |
| 8   | Workflow failure between steps   | Throw between step calls            | Replay resumes at next step                             | Passes (engine)                                                                                  |
| 9   | Failed checkpoint persistence    | Backend error on step write         | Run fails/retries, no silent skip                       | Engine-owned; behavior unverified                                                                |
| 10  | Queue backend outage             | pg-boss connection refused          | Worker backs off, jobs not lost                         | Poll logs and retries; dispatch can lose records in the mirror                                   |
| 11  | Database outage                  | Kill DB                             | Transaction rollback; no events published               | Events already delivered inside the transaction                                                  |
| 12  | External service timeout         | Slow dependency                     | Job retries with backoff; abort if deadline             | Retries; handler not cancelled                                                                   |
| 13  | Shutdown with active jobs        | SIGTERM during retry sleep          | Drain within a deadline, requeue the rest               | Waits indefinitely for the retry chain                                                           |

## 5. Assessment

- Strengths: broad unit coverage, a genuine PGLite workflow restart test,
  transaction commit/rollback tests for jobs, and fast suites.
- Weaknesses: no fault injection, no real Postgres queue/workflow tests, no
  cross-process worker tests, no security tests, no committed benchmarks.

## 6. Findings

| ID      | Severity | Finding                                                                       | Evidence                                               |
| ------- | -------- | ----------------------------------------------------------------------------- | ------------------------------------------------------ |
| TEST-01 | HIGH     | No crash/restart tests for jobs or events                                     | test inventory                                         |
| TEST-02 | HIGH     | pg-boss and workflow Postgres paths are tested only with fakes/PGLite example | `jobs-pg-boss/src/*.test.ts`; ADR-0140                 |
| TEST-03 | HIGH     | No cross-process worker acquisition or duplicate-execution tests              | `worker.test.ts`                                       |
| TEST-04 | MEDIUM   | No type-level tests for the public job/event/workflow APIs                    | no `*.test-d.ts`                                       |
| TEST-05 | MEDIUM   | No security/tenant-isolation tests                                            | none                                                   |
| TEST-06 | MEDIUM   | No committed performance regression tests                                     | root bench is app-level                                |
| TEST-07 | POSITIVE | PGLite durable workflow test covers restart, sleep, signal and idempotency    | `examples/helpdesk-app/test/workflows-durable.test.ts` |
