# 07 — Queue Engine and Job Storage

Status: Phase 7 output.

## 1. Queue architecture (verified)

`QueueEngine` (`packages/jobs/src/queue/engine.ts:42-56`) is a **synchronous**
contract:

```
enqueue(record): QueuedJobRecord
due(now, queue?): QueuedJobRecord[]
ack(id): void
fail(id, error): void
has(id): boolean
size(queue?): number
```

`DurableQueueEngine extends QueueEngine` (`queue/durable.ts:39-60`) adds async
`start`, `stop`, `health`, `lease(queue, limit, leaseMs)`, `complete`,
`retry(id, delayMs)`, `fail(id, error)`, `release(id)`.

Backends:

- **Memory** (`queue/default.ts:6`): `Map<id, record>` + failure array. Default.
- **pg-boss** (`packages/jobs-pg-boss`): a local mirror over pg-boss. `enqueue`
  writes to the mirror then calls `boss.send`; `due` reads only the mirror;
  `lease` calls `boss.fetch` and restores records; `complete/fail` call the
  boss.

Answer to "what kind of queue is it": **in-memory by default**, **Postgres-backed
only when pg-boss is explicitly installed**, with a process-local mirror in
front of it. Not broker-backed.

## 2. Job record contents

`QueuedJobRecord`: `id`, `job` (live definition object), `input`, `queue`,
`runAt`, `attempts`, `enqueuedAt`, `uniqueKey?`, `priority`.

There is **no status field** in the queue record, and no `startedAt`,
`completedAt`, `failedAt`, `error`, `result`, `lockOwner`, `tenant`, or trace
fields. Terminal errors live only in the separate in-memory failed registry.
State is therefore not reconstructible from the queue: pending exists, done
disappears.

## 3. State transitions and atomicity

| Transition | Memory | pg-boss mirror |
| --- | --- | --- |
| enqueue | `Map.set` (atomic in-process) | mirror set + async `boss.send`; failure retained until next durable op |
| acquire | none (worker claim is a separate `WeakMap`) | none through the worker; `lease()` exists but is unused |
| retry | none (in-process loop) | `retry()` sends a replacement then deletes the old row |
| complete | `Map.delete` | `boss.complete` then mirror forget |
| fail | move to failure array | `boss.fail` then mirror forget |

The mirror and pg-boss are **two sources of truth** with no transaction across
them. `retryRecord` intentionally publishes before deleting ("duplicates at
worst"), which is honest but confirms at-least-once with duplicate risk.

## 4. Acquisition and locking

- Worker acquisition: `engine.due(now)` + `claimRecord` in a process-local
  `WeakMap` (`worker/settlement.ts:13-37`). This prevents two workers **in the
  same process** from running the same record.
- Cross-process: only pg-boss locking could provide it, via `lease(lockMs)`.
  The worker never calls `lease`.
- Visibility timeout: exists only in pg-boss (`lockMs`); nothing renews it.
- Heartbeat: none.
- Stale locks: expire in pg-boss after `lockMs`; the crashed process's mirror
  is gone, so another process must `hydrate()` to see the redelivered job, and
  nothing does that automatically.
- Duplicate execution: **possible** across processes (two mirrors each hydrate
  the same row before lock semantics are consulted, or a lock expires during a
  long job).
- Recovery after worker crash: backend-dependent and not wired end to end.

## 5. Backend abstraction assessment

Strengths: small surface; memory backend trivial to test; durable extension is
additive; the mirror validates envelopes before mutating state.

Weaknesses:

1. The synchronous core cannot express I/O errors. `enqueue` returns an id
   before the backend write settles; the pg-boss mirror hides rejections until a
   later operation (`mirror.ts:51-79`).
2. `DurableQueueEngine.fail` returns `Promise<void>` where the base declares
   `void`; the code comments rely on TypeScript's void-return assignability.
   Call sites that ignore the promise (the synchronous worker path) can lose
   settlement errors.
3. `due()` is not a reservation. Any backend that returns rows without locking
   invites duplicate work.
4. Capabilities differ (leases, retries, scheduled jobs) but the interface
   does not expose a capability descriptor; consumers discover by duck typing
   (`isDurableEngine`).
5. The mirror duplicates backend state instead of projecting it on demand.

## 6. Findings

| ID | Severity | Finding | Evidence |
| --- | --- | --- | --- |
| JB-01 | CRITICAL | Default queue is in-memory with object references; no survival across process exit | `queue/engine.ts`, `queue/default.ts` |
| JB-20 | CRITICAL | `due()` is not a reservation; durable acquisition (`lease`) is unused by the worker | `worker.ts:228-241`; `durable.ts:47-51` |
| JB-21 | HIGH | No worker ownership, heartbeat or lease renewal for durable jobs | `durable.ts`; `worker.ts` |
| JB-22 | HIGH | Queue records have no status/history/error/result; terminal state is lost with the process | `engine.ts:10-23` |
| JB-23 | HIGH | Synchronous contract cannot surface enqueue/settlement I/O failures to callers | `engine.ts:43-56`; `mirror.ts:51-79` |
| JB-24 | MEDIUM | Mirror and backend are not transactionally consistent | `mirror.ts:104-145` |
| JB-25 | MEDIUM | No capability descriptor on the backend interface | `isDurableEngine` duck typing |
| JB-26 | POSITION | Envelope validation before mirror mutation is a good pattern | `mirror.ts:180-230` |
