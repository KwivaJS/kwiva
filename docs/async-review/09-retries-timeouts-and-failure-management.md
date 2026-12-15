# 09 — Retries, Timeouts and Failure Management

Status: Phase 9 output.

## 1. Retry policy (verified)

`defineJob` fields: `tries` (total attempts, default 1), `backoff`
(`fixed | exponential`, default exponential), `backoffMs`/`baseMs` (default
1000), `maxBackoffMs` (default 30 000), `jitter` (default true).
`computeBackoffDelay` (`job/execution.ts:20-32`):

```
base    = fixed ? baseDelayMs : baseDelayMs * 2^(failedAttempt-1)
capped  = min(base, maxBackoffMs)
delay   = jitter ? floor(capped * (0.5 + random()*0.5)) : capped
```

Retry scope: per job definition; no queue-level or global policy; per-dispatch
overrides do not exist.

Determinism: the delay is deterministic given the attempt and RNG, but the
attempt counter lives only in process memory. After a crash or redelivery, the
backend record's `attempts` may not reflect actual executions (the worker never
persists intermediate attempts through `retry()`).

`JobReleaseError` (throttle/overlap) reruns the **same** attempt without
consuming a try, bounded by `job.tries` releases, then normal policy applies
(`run-attempt.ts:129-140`).

## 2. Idempotency (verified)

| Mechanism | Present |
| --- | --- |
| Idempotency key on dispatch | No |
| Execution identity exposed to handler | Only `ctx.id` (one id per queue record, stable across attempts) |
| Duplicate dispatch prevention | `unique` option while a record is pending (in-memory tracker) |
| Duplicate execution prevention | No (worker settlement is not transactional with the handler) |
| Idempotency window | `unique.ttlMs` only for dispatch dedupe |
| Database-backed dedupe | No |
| External side-effect protection | No; application responsibility |

`ctx.id` is useful: a handler can use it as an idempotency key with an external
system. Nothing in the framework enforces or records that.

Retries can therefore cause duplicate payments, notifications, inserts and
external calls unless the handler is idempotent. The framework does not claim
otherwise, but the API does not surface the risk either.

## 3. Timeouts and cancellation (verified)

- `timeoutMs` is per attempt, enforced by `Promise.race` between the handler
  promise and a timer (`job/execution.ts:42-58,94-101`).
- On timeout the timer is cancelled but the handler promise is **not**
  cancelled. It continues running, may still perform side effects, and its
  rejection is observed only as an abandoned promise.
- No `AbortSignal` is created or passed to handlers or middleware.
- Worker stop does not cancel in-flight attempts.
- Resource cleanup after timeout is the handler's responsibility.

## 4. Failure states and operations

- Terminal failures go to the in-memory `failed` registry with id, queue,
  attempts, input, job reference, message, optional code, timestamp
  (`failed/registry.ts`).
- `retryFailed(id)` re-dispatches with a fresh attempt budget and removes the
  record only after dispatch succeeds.
- `retryAllFailed`, `pruneFailed(olderThanMs)`, `clearFailed` exist.
- There is no dead-letter queue, no failure retention policy across restarts,
  no job replay of a historical execution, and no job cancellation API for
  pending records (only batch cancellation).
- Error serialization keeps the message and Kwiva code, **not the stack**.
  `FailedJob` has no cause chain.

## 5. Failure classification

The system distinguishes only:

- `ValidationError` → fail fast, no retries.
- `BatchCancelledError` → control flow, no failure.
- `JobReleaseError` → release, same attempt.
- Everything else → retryable until `tries` is exhausted.

There is no distinction between transient, permanent, infrastructure, timeout,
cancellation, programmer error or external-service failures.

## 6. Findings

| ID | Severity | Finding | Evidence |
| --- | --- | --- | --- |
| JB-03 | HIGH | Retries run in-process; attempt state is not persisted; crash loses progress | `run-attempt.ts:98-156` |
| JB-04 | HIGH | Timeout abandons rather than cancels; no AbortSignal | `execution.ts:42-58,94-101` |
| JB-13 | HIGH | No framework idempotency; retries may duplicate side effects | `DefineJobOptions` |
| JB-14 | HIGH | No retryable/non-retryable classification | `run-attempt.ts:141-145` |
| JB-34 | HIGH | Failed registry and dead-letter state are in-memory only; lost on restart | `failed/registry.ts:28` |
| JB-35 | MEDIUM | Error serialization drops stack and cause | `failed/registry.ts:31-42` |
| JB-36 | MEDIUM | No per-queue/global retry policy, no retry overrides | `DefineJobOptions` |
| JB-37 | MEDIUM | No job cancellation for pending records | public API |
| JB-38 | POSITIVE | Backoff sizing with cap and jitter is well implemented and tested | `execution.ts:20-32` |
