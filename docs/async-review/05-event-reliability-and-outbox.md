# 05 — Event Reliability, Persistence and Transactional Outbox

Status: Phase 5 output. This is the most consequential area of the events audit.

## 1. Database transaction integration

Verified behavior:

1. `defineEvent` has an `afterCommit` flag; the bus checks it in `emit` and
   calls `runAfterCommit` (`packages/events/src/bus/transaction.ts:22-26`).
2. `runAfterCommit` returns `false` when no hook is installed, and `emit` then
   delivers **immediately** (`define-event-bus.ts:276-282`).
3. A repo-wide search finds `setTransactionHook` only in its definition, the
   barrel and one test. **No framework or example wiring installs it.**
4. `@kwivajs/jobs` does not use that hook. `dispatch` reads core's ambient
   transaction directly (`currentTransactionId`, `onTransactionCommit`,
   `onTransactionRollback`) and defers `engine.enqueue` until commit
   (`jobs/src/job/dispatch.ts:100-126`).
5. `@kwivajs/data` establishes the ambient scope and, after the driver commits,
   runs registered callbacks (`data/src/runtime/transaction.ts:69-86`). Callback
   failures are logged, not retried (`logFlushError`, lines 32-36).

Answers to the critical questions:

| Question                                                                    | Verified answer                                                                                                                                                                               |
| --------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Can an event be published even though its transaction rolled back?          | **Yes.** Events are not transaction-buffered; any listener side effect (mail, HTTP, job dispatch) happens immediately, even inside a transaction that later rolls back.                       |
| Can a committed transaction succeed while event publication silently fails? | **Yes, in two ways.** (a) The process can crash between commit and delivery. (b) A listener can throw after commit; the error is logged/returned but the business write is already committed. |
| Is `afterCommit` reliable today?                                            | **No.** It silently degrades to immediate delivery because no hook is installed. Even with the hook, the callback is in-memory and not durable.                                               |
| Does the jobs `afterCommit` path help events?                               | **No.** It is a separate mechanism and only defers job enqueue.                                                                                                                               |

## 2. Transactional outbox

### Current state

`@kwivajs/jobs` ships the only outbox (`jobs/src/queue/outbox.ts`):

- `OutboxRecord` contains `job: AnyJob` (live functions), `input`, queue,
  `runAt`, priority, timestamps.
- Default store is `createMemoryOutboxStore()`; no database-backed store exists
  in the repo.
- `drainOutbox` publishes rows to the engine and removes them, then returns
  counts. Nothing schedules it.
- There is no `@kwivajs/events` outbox and no event-outbox record type.

### Evaluation

| Requirement                  | Current                                                    |
| ---------------------------- | ---------------------------------------------------------- |
| Outbox schema                | Job-shaped, non-serializable (`job` object)                |
| Same-transaction persistence | Possible only if a caller supplies a DB store; none exists |
| Outbox polling               | No relay loop                                              |
| Event publication            | No event outbox at all                                     |
| Delivery acknowledgement     | Removal after enqueue                                      |
| Retry                        | None                                                       |
| Duplicate publication        | Possible (enqueue then crash before remove)                |
| Cleanup/retention            | Immediate removal                                          |
| Dead-letter                  | None                                                       |
| Multi-tenant isolation       | No tenant column                                           |
| High-volume processing       | `pending()` loads all rows by default                      |

An in-memory after-commit callback is **not** equivalent to an outbox: it
cannot survive a crash between COMMIT and delivery, and it has no retry.

### Where an event outbox belongs

Recommended split, respecting the package graph:

1. **`@kwivajs/events`** owns the event envelope, the `EventOutboxStore`
   contract, and the relay contract (append in the same transaction; read
   pending; mark delivered/failed). It must not import SQL or jobs.
2. **`@kwivajs/data`** (the only SQL-writing package) provides a Postgres/PGLite
   `EventOutboxStore` implementation and the migration, or an app supplies it.
3. **The relay** is an execution concern. It can be a job/worker in
   `@kwivajs/jobs` driven by an injected event-relay driver (the same pattern as
   the listener queue driver), or an app-owned worker. `@kwivajs/events` stays
   independent.
4. **Ordering key**: partition by aggregate/tenant so per-aggregate order is
   preserved; otherwise document unordered delivery.

### Delivery guarantees achievable

- Publish path: exactly one outbox row per event in the same transaction as
  the business write → **event is not lost**.
- Relay path: read → publish → mark delivered. A crash between publish and
  mark re-publishes → **at-least-once**.
- Consumer path: dedupe by envelope `id` in an inbox table → **effectively-once
  processing** for idempotent handlers.
- True end-to-end exactly-once is **not** achievable without transactional
  coupling to every external side effect; do not claim it.

## 3. Event inbox and idempotent consumers

Current state: **no inbox, no dedupe, no consumer state**.

Recommended minimum for integration events:

- Inbox table keyed `(consumer, event_id)` with status (`processing`,
  `processed`, `failed`), attempt count and last error.
- Insert-on-consume with a unique constraint; a duplicate event is skipped.
- Mark processed in the same transaction as the consumer's own database work
  where possible; otherwise accept at-least-once and require idempotent
  handlers.
- Deduplication window/retention configured per consumer.
- Replay is a deliberate operation that resets inbox rows for one consumer.

## 4. Findings

| ID    | Severity | Finding                                                                    | Evidence                                                       |
| ----- | -------- | -------------------------------------------------------------------------- | -------------------------------------------------------------- |
| EV-01 | CRITICAL | No event persistence; crash after commit loses the event                   | `define-event.ts:171-174`; no event store in `packages/events` |
| EV-02 | CRITICAL | `afterCommit` silently delivers immediately; hook never installed          | `bus/transaction.ts:22-26`; grep                               |
| EV-20 | CRITICAL | Events emitted inside a transaction are delivered before commit/rollback   | no transaction buffering in `emit`                             |
| EV-21 | HIGH     | Only outbox is job-shaped, memory-backed, non-serializable and unscheduled | `jobs/src/queue/outbox.ts`                                     |
| EV-22 | HIGH     | No event inbox, dedupe, or consumer processing state                       | absent                                                         |
| EV-23 | MEDIUM   | No dead-letter or failure retention for undeliverable events               | absent                                                         |
| EV-24 | MEDIUM   | No tenant column in the outbox/consumer model                              | `OutboxRecord`                                                 |
| EV-25 | POSITIVE | `defer()` gives discard-on-failure buffering inside one process            | `bus/defer.ts`, `bus/ops.ts:98-106`                            |

## 5. Required architectural decision (for doc 23)

- Local domain/application events: keep in-process dispatch, synchronous or
  after-response.
- Integration events: require the outbox path. The event definition declares
  durable delivery; the bus writes the envelope to the outbox before the
  transaction commits; a relay publishes; consumers use an inbox.
- Never present `afterCommit` as a reliability mechanism. Either install a
  working hook and document its crash window, or remove the flag in favor of
  the outbox.
