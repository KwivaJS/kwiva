# M6 — Jobs

**Goal:** `@kwivajs/jobs` package: `defineJob`, `defineTask`, queue, scheduler — plus the upgrade batches: built-in job middleware + release semantics + unique jobs (6.4), batch handles with cancellation/progress + `afterCommit` (6.5), worker limits + failed retry + lifecycle events + metrics (6.6), and timezone-aware scheduling + connection priorities (6.7).

**Depends on:** M2 (data), M3 (http).
**Enables:** M8 (CLI commands, example app).

---

## Skills to load

| Skill                             | When                                  |
| --------------------------------- | ------------------------------------- |
| `clean-architecture`              | All batches — engine seal             |
| `error-handling-patterns`         | Batch 6.1 — retry/backoff             |
| `workflow-orchestration-patterns` | Batch 6.1 — saga patterns (reference) |
| `typescript-advanced-types`       | Batch 6.2 — task type inference       |
| `verification-before-completion`  | M6 gate — final verification          |

---

## Batch 6.1 — defineJob + queue engine

**Skills:** `error-handling-patterns`

**Description:** Implement `defineJob` for background work with retries,
backoff, and worker dispatch. Convention-based naming: const name IS the
identity — no string name argument. Const names must end with `Job` suffix.

### Checklist

- [x] Create `packages/jobs/src/define-job.ts`
- [x] `defineJob(options)`:
  ```ts
  const SendEmailJob = defineJob({
    input: sendEmailInput,
    retry: { attempts: 3, backoff: 'exponential' },
    handler: async (input) => { ... },
  })
  ```
  - No string name argument — const reference is the identity
  - Const names must end with `Job` suffix
  - (Superset shipped: `tries`/`backoff`/`backoffMs`+`baseMs`/`maxBackoffMs`/
    `jitter`/`timeoutMs`/`queue`/`middleware`/`onSuccess`/`onFailure`;
    `retry.attempts` spelling from this spec maps to `tries`.)
- [x] `dispatch(job, input)` — enqueue a job (+ `delayMs`/`runAt`/`queue` opts)
- [x] Worker: poll queue, execute job, handle retries
- [x] Queue engine interface (pluggable: in-memory, Redis, etc.)
- [x] Export `defineJob`, `dispatch`

### Documentation

- `docs/framework/07-feature-catalog.md#definejob` — defineJob signature
- `docs/framework/06-package-map.md` — @kwivajs/jobs surface

### Commit

```
feat(jobs): implement defineJob with queue engine
```

---

## Batch 6.2 — defineTask + scheduler

**Skills:** `workflow-orchestration-patterns` (reference)

**Description:** Implement `defineTask` for scheduled and console tasks.
This was previously a separate `@kwivajs/tasks` package, now absorbed into
`@kwivajs/jobs`. Convention-based naming: const name IS the identity — no string
name argument. Const names must end with `Task` suffix.

### Checklist

- [x] Create `packages/jobs/src/define-task.ts`
- [x] `defineTask(options)`:
  ```ts
  const CleanupTask = defineTask({
    schedule: '0 2 * * *',  // cron expression
    handler: async () => { ... },
  })
  ```
  - No string name argument — const reference is the identity
  - Const names must end with `Task` suffix
- [x] Scheduler: evaluate cron, dispatch on schedule
- [x] CLI wiring: `kwiva task <name>` — DEFERRED to M8 (noted in code + catalog)
- [x] Export `defineTask`

### Documentation

- `docs/framework/07-feature-catalog.md#deftask` — defineTask signature
- `docs/framework/06-package-map.md` — @kwivajs/jobs surface

### Commit

```
feat(jobs): implement defineTask with scheduler
```

---

## Batch 6.3 — Package exports + config integration

**Skills:** `clean-architecture`

**Description:** Finalize exports, add jobs config schema, verify gates.

### Checklist

- [x] Export from `packages/jobs/src/index.ts`: `defineJob`, `defineTask`, `dispatch`
      (+ `dispatchSync`/`dispatchChain`/`dispatchBatch`, `startWorker`,
      `startScheduler`, `runTask`, `fakeQueue`, cron/config/failure helpers + types)
- [x] Config schema: queue driver, scheduler settings
- [x] Verify engine-seal test passes
- [x] Verify graph gate passes

### Documentation

- `docs/framework/06-package-map.md` — @kwivajs/jobs surface

### Commit

```
feat(jobs): finalize package exports and config integration
```

---

## M6 gate

```bash
cd packages/jobs
bun run typecheck
bun test
cd ../..
cd packages/data
bun run typecheck
bun test
cd ../..
bun test test/functionality/
```

Create changesets: `@kwivajs/jobs` — minor bump — "Job middleware, unique jobs, batches with cancellation, afterCommit, worker limits, failed retry, lifecycle events, metrics, timezone-aware scheduling."; `@kwivajs/core` — patch — "Ambient batch + transaction scopes."; `@kwivajs/data` — patch — "afterCommit flush in transaction()."

### What DONE looks like

- `packages/jobs/src/define-job.ts` exports `defineJob`, `dispatch`
- `packages/jobs/src/define-task.ts` exports `defineTask`
- `packages/jobs/src/middleware.ts` exports `throttle`, `withoutOverlap`,
  `skipIfBatchCancelled`, `JobReleaseError`, `BatchCancelledError`
- `packages/jobs/src/unique.ts` exports the unique-key tracker
- `packages/jobs/src/batches.ts` exports the batch registry + handles
- `packages/jobs/src/job-events.ts` exports the lifecycle emitter
- `packages/jobs/src/metrics.ts` exports `queueMetrics`
- `dispatch` supports unique dedupe, priorities, and `afterCommit`
- `dispatchBatch` returns handles with cancel/progress
- `retryFailed` / `retryAllFailed` re-enqueue failed records
- Worker supports `maxJobs`, idle backoff, `stopWhenEmpty`
- Cron + scheduler are timezone-aware; `JobsConfig.connections` validated
- Config schema integrated with `@kwivajs/core`
- All type-check and pass tests
- Engine-seal and graph gates pass
- Changesets created

---

## Batch 6.4 — Job middleware built-ins + release + unique (upgrade)

**Skills:** `error-handling-patterns`

**Description:** Laravel job-middleware equivalents as `JobMiddleware`:
`throttle(key, { max, windowMs })` (over-limit attempts throw
`JobReleaseError`), `withoutOverlap(key)` (the job-level counterpart of the
scheduler's `withoutOverlapping(task)`; contention releases), and
`skipIfBatchCancelled()` (throws `BatchCancelledError` inside cancelled
batches — propagates through `executeWithRetry` untouched). Release
semantics: `JobReleaseError(delayMs)` sleeps and reruns the SAME attempt
without consuming a try (bounded by `tries`). Unique jobs:
`defineJob({ unique: { key, ttlMs? } })` — at most one pending record per
key (duplicates return the owning id; `ttlMs` holds past completion); the
engine-agnostic tracker lives in `unique.ts` (liveness via new
`QueueEngine.has(id)`), records carry `uniqueKey`, the worker settles keys
on ack/fail. `defineJob` also gains `afterCommit` and `priority` (no
`engine.release` — in-process retry subsumes it; durable drivers add lease
ops later).

### Checklist

- [x] Create `packages/jobs/src/middleware.ts` + `batch-state.ts`
- [x] Core `packages/core/src/context/batch-als.ts`
- [x] `executeWithRetry`: release handling + cancel propagation
- [x] Create `packages/jobs/src/unique.ts`; `QueueEngine.has(id)`
- [x] `defineJob({ unique, afterCommit, priority })` + validation
- [x] Worker settles unique keys on ack/fail

### Commit

```
feat(jobs): add built-in job middleware, release semantics, and unique jobs
```

---

## Batch 6.5 — Batches upgrade + afterCommit (upgrade)

**Skills:** `workflow-orchestration-patterns` (reference)

**Description:** `dispatchBatch` creates a registry record and returns it on
the result (`BatchResult.handle`): `cancel()` marks the batch (unstarted
members skip; `skipIfBatchCancelled` aborts retries), `progress()` snapshots
counts, `skipped` joins the outcome (skips never fail). Members run through
a pool (`concurrency` option, default all-at-once) inside `runWithBatch`.
`afterCommit`: core `transaction-als.ts` (`runInTransaction`,
`onTransactionCommit/Rollback`, flushers); `@kwivajs/data`'s `transaction()`
establishes the outermost scope and flushes on commit/rollback; `dispatch`
with `afterCommit` (job default, per-call wins) pre-generates the id,
pre-claims the unique key, enqueues on commit, and releases the claim on
rollback. Outside a transaction it enqueues at once.

### Checklist

- [x] Create `packages/jobs/src/batches.ts`
- [x] Rewrite `dispatchBatch` (pool, handles, cancel, progress, skipped)
- [x] Core `packages/core/src/context/transaction-als.ts`
- [x] Data `transaction()` establishes + flushes the scope
- [x] `dispatch(..., { afterCommit, priority })`; connection priorities

### Commit

```
feat(jobs): add batch handles with cancellation and progress, afterCommit dispatch
```

---

## Batch 6.6 — Worker upgrades, failed retry, lifecycle events, metrics (upgrade)

**Skills:** `error-handling-patterns`

**Description:** Worker: `maxJobs` (stop scheduling after N terminal
outcomes), idle backoff (`maxPollMs`, doubling when empty, reset on work),
`stopWhenEmpty()` (quiescence halt — delayed records not awaited), live
stats registration. Failed retry: `FailedJob.job?` recorded by the worker;
`retryFailed(id)` / `retryAllFailed()` re-enqueue with a fresh budget
(Laravel `queue:retry`; hand-recorded entries return null). Lifecycle
events: `onJobEvent('processing' | 'retrying' | 'processed' | 'failed')`
fired from `executeWithRetry` (all paths incl. `dispatchSync`) and batch
cancellation emits nothing. Metrics: `queueMetrics()` (pending + by-queue,
failed, processed/succeeded/in-flight, worker count).

### Checklist

- [x] Worker options + `stopWhenEmpty` + stats registry
- [x] `FailedJob.job?`; `retryFailed` / `retryAllFailed` in `dispatch.ts`
- [x] Create `packages/jobs/src/job-events.ts`; emit everywhere
- [x] Create `packages/jobs/src/metrics.ts`

### Commit

```
feat(jobs): worker limits, failed-job retry, lifecycle events, and queue metrics
```

---

## Batch 6.7 — Scheduler timezone + connection priorities (upgrade)

**Skills:** `clean-architecture`

**Description:** Timezone-aware cron (`isDue` / `nextRun` accept an IANA
zone via Intl wall-clock; invalid zones throw `TypeError`; DST-safe by
absolute-minute marching); `startScheduler({ timeZone })` validated eagerly
(wired from `JobsConfig.scheduler.timezone` at boot). `JobsConfig`
gains `connections` (per-queue `{ priority }`); `setConnectionPriorities`
feeds dispatch fallback (call → job → connection → 0); memory `due()`
orders priority-desc, runAt, enqueuedAt.

### Checklist

- [x] `cron.ts`: `tzParts` / `assertValidTimeZone` + zone params
- [x] `scheduler.ts`: `timeZone` option + validation
- [x] `jobs-config.ts`: `connections` + validation
- [x] `queue.ts`: connection priority map + priority-ordered `due()`

### Documentation

- `docs/framework/07-feature-catalog.md#definejob` — middleware built-ins,
  unique, afterCommit, release, events, metrics
- `docs/framework/07-feature-catalog.md#deftask` — timezone
- `docs/framework/06-package-map.md` — @kwivajs/jobs surface

### Commit

```
feat(jobs): add timezone-aware scheduling and connection priorities
```
