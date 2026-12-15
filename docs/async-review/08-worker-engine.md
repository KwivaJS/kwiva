# 08 — Worker Engine and Job Execution Lifecycle

Status: Phase 8 output.

## 1. Worker lifecycle (verified)

`startWorker(options)` (`packages/jobs/src/worker/worker.ts:274-301`):

1. Validate options (concurrency ≥ 1, pollMs ≥ 1, maxPollMs ≥ pollMs, maxJobs ≥ 1).
2. Resolve the engine (default engine unless passed).
3. Create state: in-flight id set, tracked task set, counters.
4. Register stats with the metrics registry.
5. Run one poll immediately, then schedule with idle backoff (doubling up to `maxPollMs`, reset on work).
6. `stop()` sets `stopped`, clears the timer, unregisters stats, awaits all tracked tasks.
7. `stopWhenEmpty()` stops once nothing is due and nothing is in flight (delayed records are not awaited).

Deployment surfaces:

- In-process: `startAppRuntime` starts the scheduler and a jobs worker for
  `default`, `mail`, `search` and `defaultQueue` in `kwiva dev/serve`
  (`cli/src/server/app-runtime.ts:59-91`).
- Standalone: `queue:work {--queue=} {--concurrency=4} {--stop-when-empty}`
  (`cli/src/commands/ops.ts:58-75,245-246`).
- Workflows: `kwiva workflows:work` starts the OpenWorkflow worker.

So independent worker deployment is supported in principle; both processes
share the same app bootstrap and therefore the same global state model.

## 2. Execution model

- Sequential acquisition, concurrent execution up to `concurrency`.
- Bounded by worker-wide slots only.
- No per-queue pools: `queues` filters records; one shared slot pool.
- No per-job, per-tenant or distributed concurrency.
- Isolation: jobs share the process, globals and event loop. A CPU-bound
  handler blocks other jobs despite "concurrency".
- `pollOnce` returns `true` while slots are full, so the poll keeps the fast
  interval.

## 3. Resilience

| Scenario | Behavior |
| --- | --- |
| Worker task throws | Caught in `track`, logged, record still settled in `processRecord` finally |
| Poll throws | Logged, loop rescheduled |
| Unhandled handler exception | Converted to a failed attempt by `executeWithRetry` |
| Database disconnection | Surfaces as a poll or settlement error; logged; loop continues; no circuit breaker |
| Queue disconnection | Same |
| Job timeout | `Promise.race` abandons the handler; handler keeps running |
| Abort | No abort signal exists |
| Long-running handler | Occupies a slot indefinitely; no deadline |
| Memory exhaustion | No payload/result cap at the worker layer |
| Graceful shutdown | Drains tracked tasks; in-flight retry sleeps cannot be interrupted; no shutdown deadline |
| Worker crash | Memory engine loses records; pg-boss lock expires but acquisition is not wired |
| Restart | No recovery of in-process unique/throttle/overlap/batch state |

## 4. Dependency injection and context

There is no application context passed to job handlers. `JobExecutionContext`
contains `id`, `queue`, `attempt`, `input`, `logger`. Services are reached by
module imports and process-global runtimes (`getDb`, `getDefaultEngine`,
`getEventBus`, `getWorkflowsRuntime`), not by a scoped container.

Consequences:

- A job never requires an HTTP request, which is good.
- Request-scoped data (tenant, actor, auth, trace) is **not propagated** except
  the transaction callbacks used by `afterCommit`.
- A job dispatched from a request can inherit a transaction boundary only
  through `afterCommit`; it cannot inherit tenant/actor context.
- There is no resource-disposal seam for per-job scoped dependencies.

## 5. Findings

| ID | Severity | Finding | Evidence |
| --- | --- | --- | --- |
| JB-27 | HIGH | No abort signal or forced termination; timed-out jobs keep running | `worker.ts:179-216`; `job/execution.ts` |
| JB-28 | HIGH | No lease heartbeat or crash recovery in the worker loop | `worker.ts`; `durable.ts` |
| JB-29 | HIGH | No tenant/actor/trace/request context propagation into job handlers | `definition.ts:26-33` |
| JB-30 | MEDIUM | Concurrency is worker-wide only; CPU-bound handlers block the event loop | `worker.ts:104-107,226-242` |
| JB-31 | MEDIUM | `stop()` has no deadline and cannot interrupt retry sleeps | `worker.ts:289-300` |
| JB-32 | MEDIUM | No circuit breaker or backoff for persistent backend outages | poll loop |
| JB-33 | POSITIVE | Poll loop, idle backoff, in-process claims and settlement are clean and well tested | `worker.ts`, `settlement.ts`, 154 passing tests |
