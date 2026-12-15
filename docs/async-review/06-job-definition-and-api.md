# 06 — Job Definition and Public Job API

Status: Phase 6 output.

## 1. Job definitions (verified)

`defineJob(options)` (`packages/jobs/src/job/definition.ts:173-221`) returns a
frozen `Job<TInput>`; the module const is the identity.

| Concern | Current |
| --- | --- |
| Identity | Object reference; no string name |
| Payload schema | Optional Standard Schema, validated at dispatch and before every attempt |
| Handler | `(input, ctx) => unknown \| Promise<unknown>` |
| Queue | `queue` (default `default`), overridable per dispatch |
| Retries | `tries` (total attempts, default 1), `backoff` fixed/exponential, `backoffMs`/`baseMs`, `maxBackoffMs`, `jitter` |
| Timeout | `timeoutMs` per attempt |
| Middleware | Array of `(ctx, next)` wrappers |
| Unique | `{ key(input), ttlMs? }` |
| Transaction | `afterCommit` default per job |
| Priority | Number, higher first |
| Encryption | `encrypted` at rest |
| Hooks | `onSuccess`, `onFailure` |
| Registration | None for memory; pg-boss needs an external `jobs` key registry |
| Reuse across workers | Possible in the same process; across processes only if definitions are registered identically under stable keys |

Absent from the definition model: idempotency key, per-job concurrency key,
rate-limit declaration (only middleware), tags/metadata, retryable-error
classification, deadline, abort signal, owner/tenant, version.

## 2. Dispatch API (verified)

`dispatch(job, input, opts)` supports: `queue`, `delayMs`, `runAt`, `engine`,
`now`, `afterCommit`, `priority`, `encrypt`
(`job/dispatch.ts:26-52`). Related entry points: `dispatchAfterResponse`,
`dispatchSync`, `dispatchChain`, `dispatchBatch`.

Present: immediate, delayed, scheduled-at, named queue, priority, transaction
deferral, engine override.
Absent: bulk dispatch, idempotency key, trace context, metadata, tags, per-job
concurrency, and an explicit inline-vs-queued distinction in the type system
(`dispatchSync` is explicit, which is good; `dispatchChain`/`dispatchBatch`
are inline despite looking queued).

## 3. Job context (verified)

`JobExecutionContext` is exactly:

```
{ id, queue, attempt, input, logger }
```

(`definition.ts:26-33`.)

Absent: maximum attempts, queue deadline, abort signal, tenant context, actor
context, correlation/trace IDs, execution timestamp, idempotency information,
scoped service container, request context.

There is no `AppContext` in a job handler. A job can close over imports and use
the logger, but it cannot resolve request-scoped services through a framework
seam. This is a design choice, not a bug, but it means jobs that need database
or auth context must import process-global runtime state directly.

## 4. Findings

| ID | Severity | Finding | Evidence |
| --- | --- | --- | --- |
| JB-08 | MEDIUM | Job context lacks tenant, actor, correlation/trace, deadline, signal, idempotency info | `definition.ts:26-33` |
| JB-13 | HIGH | No idempotency key or execution identity in the job API; retries can repeat external side effects | `DefineJobOptions` |
| JB-14 | HIGH | No retryable/non-retryable error classification; every non-validation error retries | `run-attempt.ts:141-145` |
| JB-15 | MEDIUM | No per-job concurrency key; only worker-wide concurrency and process-local middleware | `DefineJobOptions`; `worker.ts:104-107` |
| JB-16 | MEDIUM | No bulk dispatch API | `dispatch.ts` |
| JB-17 | MEDIUM | Chains/batches are inline execution, not queued orchestration | `orchestration/chain.ts`, `batch.ts` |
| JB-18 | MEDIUM | No job versioning; a deployed handler change can reinterpret persisted payloads | envelope has no version |
| JB-19 | POSITIVE | Strong input typing, schema re-validation per attempt, middleware chain, hooks and encryption are solid ergonomics | `definition.ts`, `execution.ts` |
