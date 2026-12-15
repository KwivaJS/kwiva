# 10 — Scheduling, Delayed Jobs and Concurrency Control

Status: Phase 10 output.

## 1. Scheduling (verified)

Mechanism: `defineTask({ schedule })` + `startScheduler({ tasks, tickMs, clock, timeZone })`
(`packages/jobs/src/schedule/scheduler.ts`). Each tick evaluates `isDue(cron, now, tz)`
and dispatches the task as an ad-hoc `defineJob` through the queue.

| Concern | Behavior |
| --- | --- |
| Delayed jobs | `dispatch(..., { delayMs })` or `runAt`; memory engine filters `runAt <= now` |
| One-time scheduled jobs | `runAt` only |
| Recurring jobs | Cron tasks via the scheduler |
| Cron expressions | 5-field + `@macros`, parsed by Kwiva and evaluated by Croner |
| Time zones | IANA zone validated at boot; Croner evaluates in the zone |
| DST transitions | Delegated to Croner; **[not verified]** by a test in this audit |
| Missed schedules | **Not replayed**; there is no last-run record, so a down process simply skips runs |
| Schedule persistence | **None**; tasks are code, `nextRun` is not stored |
| Schedule modification | Code change only |
| Schedule cancellation | `scheduler.stop()` clears the interval |
| Scheduler lifecycle | `setInterval` (unref'd), `stop()` clears it; dispatched jobs continue |
| Duplicate schedule prevention | In-process `preventOverlapping` set only |
| Distributed scheduling | **None** |

### Duplicate-dispatch hazard

`isDue` matches at **minute precision** (`schedule/parse.ts:138-141`), and the
scheduler keeps **no last-run state**. Consequences:

- With `tickMs < 60 000` (or timer drift causing two ticks inside one minute),
  the same task is dispatched multiple times in the same minute.
- Every application instance runs the same tick, so N instances dispatch N
  copies.
- `withoutOverlapping` prevents overlap only within one process.

The default `tickMs` is 60 000 and the scheduler timer is unref'd, which reduces
but does not eliminate the same-minute double tick.

## 2. Concurrency control (verified)

| Control | Scope |
| --- | --- |
| Worker concurrency | Per worker process, all queues share the slots |
| Queue-specific concurrency | Not supported (queues are a filter) |
| Per-job concurrency | Not supported |
| Per-key concurrency | `withoutOverlap(key)` middleware, process-local `Map` |
| Per-tenant concurrency | Not supported |
| Distributed limits | Not supported |
| Locking | In-memory only; TTL bounds crash-held locks |
| Fairness | None; priority then runAt then enqueuedAt |
| Starvation | Possible: a continuous high-priority queue starves lower ones |
| Priority | Record priority, sorted at `due()` |

## 3. Rate limiting and throttling (verified)

`throttle(key, { max, windowMs, releaseMs })` implements a **fixed window**
counter in a process-local `Map`. Over-limit attempts throw `JobReleaseError`,
which sleeps `releaseMs` and reruns the same attempt.

Present: fixed window, per-key, release/retry-after behavior.
Absent: sliding window, token bucket, global/per-queue/per-tenant limits,
shared counters across workers, persistence, burst smoothing.

Because every worker has its own map, the effective rate is
`max × number_of_workers` (plus reset-window skew).

## 4. Findings

| ID | Severity | Finding | Evidence |
| --- | --- | --- | --- |
| JB-07 | HIGH | Scheduler has no distributed lock or last-run state; multiple instances and sub-minute ticks duplicate task runs | `scheduler.ts:118-129,148-166`; `parse.ts:138-141` |
| JB-39 | HIGH | No persisted schedule state; missed runs are not detected or replayed | `scheduler.ts` |
| JB-40 | HIGH | Rate limits and overlap locks are process-local; effective limits multiply by worker count | `middleware/builtins.ts:47,105` |
| JB-41 | MEDIUM | No per-queue/per-tenant concurrency; shared slot pool | `worker.ts:104-107,226-242` |
| JB-42 | MEDIUM | Priority scheduling can starve low-priority queues | `engine.ts:98-111` |
| JB-43 | MEDIUM | No fairness or weighted queue scheduling | same |
| JB-44 | LOW | No durable delayed-job index beyond the backend's own `startAfter` |
| JB-45 | POSITIVE | Cron parsing, timezone validation and tick purity (`tick(now)`) are testable and well tested | `parse.ts`, `timezone.ts`, `scheduler.test.ts` |
