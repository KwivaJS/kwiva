# @kwivajs/jobs

Background work for Kwiva: queued jobs, chains and batches, retries with
backoff, throttling and overlap locks, a worker pool, and a cron scheduler.

The in-process memory driver ships in this package; the durable `pg-boss`
driver is the opt-in `@kwivajs/jobs-pg-boss` adapter.

## Install

```bash
bun add @kwivajs/jobs
```

## What it owns

- `defineJob` — a queued job with a Standard Schema input contract, queue
  name, tries, backoff, timeout, middleware, uniqueness and lifecycle hooks.
- Dispatch: `dispatch`, `dispatchSync`, `dispatchAfterResponse`,
  `dispatchChain`, `dispatchBatch`, `cancelBatch`, `batchProgress`.
- Retry and failure handling: `computeBackoffDelay`, `executeJobOnce`,
  failed-job records (`failedJobs`, `retryFailed`, `pruneFailed`).
- Middleware: `throttle(key, …)`, `withoutOverlap(key, …)`,
  `skipIfBatchCancelled()`.
- The worker: `startWorker({ queues, concurrency, pollMs })`.
- `defineTask` plus the cron scheduler: `startScheduler`, `nextRun`, `isDue`,
  `parseCron`, `withoutOverlapping`, `runTask`.
- Observability: `onJobEvent`, `queueMetrics`, worker stats.
- `fakeQueue()` for tests: `assertDispatched`, `assertNotDispatched`,
  `assertNothingDispatched`, `assertDispatchedCount`.
- `validateJobsConfig` / `JobsConfig` for `src/config/jobs.ts`.

## Usage

### Job

**Const names end with `Job`:**

```ts
import { defineJob, throttle } from "@kwivajs/jobs";

export const SendEmailJob = defineJob({
  queue: "mail",
  tries: 3,
  backoff: "exponential",
  backoffMs: 1000,
  timeoutMs: 5000,
  middleware: [throttle("mail", { max: 10, windowMs: 60_000 })],
  handler: async (input: { to: string; subject: string }) => {
    await send(input);
  },
});
```

Dispatch with the job itself (the const reference is the identity):

```ts
import { dispatch } from "@kwivajs/jobs";

await dispatch(SendEmailJob, { to: "ada@example.com", subject: "Hi" });
```

An optional `input` Standard Schema validates payloads at dispatch time.
`unique: { key, ttlMs }` keeps at most one pending job per key;
`afterCommit: true` enqueues after the surrounding transaction commits.

### Chains and batches

### Chains and batches

```ts
import { dispatchBatch, dispatchChain } from "@kwivajs/jobs";

const chain = await dispatchChain([
  { job: FetchFeedJob, input: { url } },
  { job: SummarizeJob, input: { feedId } },
  { job: NotifyJob, input: { feedId } },
]);
if (!chain.ok) console.error(chain.error);

const batch = await dispatchBatch({
  jobs: rows.map((row) => ({ job: BulkImportJob, input: row })),
  concurrency: 4,
});
batch.results; // per-entry results in input order
batch.handle.cancel();
```

### Worker

```ts
import { startWorker } from "@kwivajs/jobs";

const worker = startWorker({ queues: ["default", "mail"], concurrency: 4 });
worker.stop();
```

### Task and scheduler

**Const names end with `Task`:**

```ts
import { defineTask, runTask, startScheduler } from "@kwivajs/jobs";

export const CleanupTask = defineTask({
  schedule: "0 2 * * *", // 5-field cron or @daily/@hourly/…
  handler: async ({ now, logger }) => {
    logger.info("cleanup", { now });
  },
});

await runTask(CleanupTask);

const scheduler = startScheduler({
  tasks: [CleanupTask],
  tickMs: 60_000,
  timeZone: "America/New_York",
});
```

Ticks wrap each due task as an ad-hoc job and dispatch it through the queue;
`kwiva queue:work` and `kwiva schedule:work` drive the same machinery from the
CLI.

### Testing

```ts
import { fakeQueue } from "@kwivajs/jobs";

const queue = fakeQueue();
await doWork();
queue.assertDispatched(SendEmailJob);
queue.restore();
```

## Configuration

```ts
// src/config/jobs.ts
import { defineConfig, env } from "@kwivajs/core";

export default defineConfig({
  driver: env("JOBS_DRIVER", "memory"), // or "pg-boss"
  connections: {
    default: { queue: "default" },
  },
  scheduler: { timezone: env("JOBS_TIMEZONE", "UTC") },
});
```

Durable queues come from `@kwivajs/jobs-pg-boss`; credentials stay in env.

## Main exports

`defineJob`, `defineTask`, `dispatch`, `dispatchSync`,
`dispatchAfterResponse`, `dispatchChain`, `dispatchBatch`, `startWorker`,
`startScheduler`, `runTask`, `nextRun`, `isDue`, `parseCron`, `throttle`,
`withoutOverlap`, `skipIfBatchCancelled`, `onJobEvent`, `queueMetrics`,
`fakeQueue`, `failedJobs`, `retryFailed`, `pruneFailed`, `computeBackoffDelay`,
`setDefaultEngine`, `getDefaultEngine`, `validateJobsConfig`, and the exported
types (`JobsConfig`, `ConnectionConfig`, `QueueEngine`, `WorkerOptions`, …).

## Documentation

- <https://kwiva.js.org>
- [Jobs, tasks and scheduling](https://github.com/KwivaJS/kwiva/blob/main/docs/framework/07-feature-catalog.md#definejob)
- [CLI queue commands](https://github.com/KwivaJS/kwiva/blob/main/docs/framework/cli-reference.md)
- [Package map](https://github.com/KwivaJS/kwiva/blob/main/docs/framework/06-package-map.md#kwivajobs--background-work)
