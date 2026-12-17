# Events and jobs

> One background-execution model instead of three overlapping ones.
> Current state: jobs, workflows and queued events each implement retries, workers
> and state independently.

## 1. The problem

| System               | Owns                                                         | Duplicates                   |
| -------------------- | ------------------------------------------------------------ | ---------------------------- |
| `@kwivajs/jobs`      | queue, worker, retries, scheduler, batches, outbox, failures | retry/backoff, event emitter |
| `@kwivajs/events`    | bus, listeners, deferred/queued delivery                     | retry loop, queue seam       |
| `@kwivajs/workflows` | durable runs, steps, worker, leases                          | worker/lease/retry concepts  |

Three retry implementations, three worker lifecycles, three persistence stories.

## 2. Target model

```
Events (in-process, synchronous by default)
   └─ queued listener ─┐
Mail deferral ─────────┤
Scheduled tasks ───────┼──►  Jobs runtime  ──►  Queue engine (memory | pg-boss)
Workflows (optional) ──┘         │
                                └─ Worker (leases, retries, failures)
```

- **Events** own pub/sub and listener registration. A queued listener is dispatched as a job.
- **Jobs** own durable execution: queue, worker, retry policy, scheduler, batching, unique keys, outbox, failed registry, metrics.
- **Mail** deferral uses jobs instead of `setTimeout`.
- **Workflows** are either a jobs feature (long-running orchestration) or a separate optional engine with a clear boundary; v1 should not ship two durable engines. Recommendation: defer `@kwivajs/workflows` until jobs is stable, or implement workflows on top of the jobs engine.

## 3. Events design

```ts
export const UserCreated = defineEvent<{ id: string }>({ queued: true });

UserCreated.on("send-welcome", sendWelcome); // listener by name
await emit(UserCreated, { id });
```

- In-process synchronous dispatch by default.
- `queued: true` or a `ShouldQueue` listener dispatches a job.
- `afterCommit` is a real hook installed by the database runtime.
- Fakes record emissions; `fakeEvents()` in tests.
- The bus is instance-scoped (one per app), not a module global.

## 4. Jobs design

```ts
export const SendWelcome = defineJob({
  tries: 3,
  backoff: "exponential",
  unique: { key: ({ userId }) => `welcome:${userId}` },
  handler: async ({ userId }) => { ... },
});

await dispatch(SendWelcome, { userId });

startWorker({ queues: ["default"], concurrency: 5 });
startScheduler();
```

- The queue engine contract is **async** (`enqueue/lease/ack/fail/due`) from the start; no sync contract with async hidden behind it.
- Durable engine (pg-boss) implements the same async contract natively.
- Worker uses leases + heartbeats so a crash recovers work.
- One retry policy from `@kwivajs/core/work`.
- Outbox: database-backed for at-least-once dispatch after commit.
- Scheduler: one leader election mechanism for multi-process.
- Metrics and failed registry are queryable, not in-memory arrays.

## 5. Runtime ownership

- The app instance owns the queue engine, worker and scheduler handles.
- `close()` drains and stops them.
- Job handlers run in their own runtime scope with tenant/auth captured from the payload.
- No process-global default engine.

## 6. Drivers

| Engine  | Use                   |
| ------- | --------------------- |
| memory  | dev/test              |
| pg-boss | production (Postgres) |

Redis is a later adapter if demanded.

## 7. Testing

- `fakeQueue()` records dispatched jobs and can run them synchronously.
- Event fakes.
- Time control for scheduler tests.
- Integration test with the durable engine against PGlite/Postgres.

## 8. v1 scope

- P0: events in-process, jobs memory + pg-boss, worker with leases, retries, scheduler, afterCommit.
- P1: batches/chains, unique jobs, failed registry, outbox.
- P2: workflows, metrics dashboard, Redis adapter.
