# 11 — Workflow Definition and Orchestration Engine

Status: Phase 11 output.

## 1. Definition API (verified)

`defineWorkflow<Input, Output, RawInput>(options, handler)`
(`packages/workflows/src/definition/define-workflow.ts`).

| Concern | Current |
| --- | --- |
| Identity | `options.name` is the durable identity; the const name is the Kwiva identity by convention (not enforced in code) |
| Version | Optional `version?: string`, forwarded into the spec |
| Input schema | Optional Standard Schema, forwarded to the engine spec |
| Output type | Generic `Output`; no runtime schema |
| Options | `retryPolicy?: Partial<RetryPolicy>`, `schedules?: OwScheduleOptions & { input? }` |
| Handler | `({ input, step, version, run }) => Output \| Promise<Output>` |
| Trigger | `start(input, runOptions?)`, `schedule(input, options)`, plus engine schedules |
| Registration | `registerWorkflows` → `client.implementWorkflow(spec, fn)` |
| Metadata | Whatever the engine `context`/`config` carries; Kwiva adds none |
| Composition | `step.runWorkflow(childSpec, input)` |

The `step` object is OpenWorkflow's and is passed through unchanged (ADR-0140
D3): `step.run(name/config, fn)`, `step.runWorkflow`, `step.sleep`,
`step.sendSignal`, `step.waitForSignal`
(`openworkflow/dist/core/workflow-function.d.ts:49-61`).

This is a hybrid declarative/procedural model: the workflow is declared, but
control flow is ordinary TypeScript inside the handler.

## 2. Execution model (verified)

The engine is a **worker-driven durable state machine with replay and step
memoization**, persisted in a backend:

- A run row is created (pending), claimed under a lease by a worker, and
  executed by replaying the handler.
- Each `step.run` checks step history. Completed attempts return their
  persisted output without re-executing; missing ones create an attempt and
  execute.
- `step.sleep` throws an internal `SleepSignalError` that parks the run with a
  resume time instead of holding a worker.
- `step.waitForSignal` parks the run in a signal-wait context; `sendSignal`
  wakes matching runs.
- Step and workflow retry policies, deadlines, leases and cancellation are
  engine features (`dist/worker/execution.js`, `dist/worker/step-history.js`).

Kwiva does not implement any of this. Verified Kwiva code is the adapter and
runtime only.

## 3. Steps

| Concern | Behavior |
| --- | --- |
| Step identity | User-supplied name (default child workflow name for `runWorkflow`) |
| Inputs/outputs | Function arguments and JSON-serializable return value persisted by the engine |
| Persistence | Step attempt rows (status, output, error, timestamps) |
| Retries | Per-step retry policy; engine default `maximumAttempts: 10` with exponential backoff unless overridden |
| Timeouts | Engine context timeout/deadline support |
| Idempotency | Step results are reused after persistence, but a retry after a side effect and before persistence duplicates the side effect |
| Execution history | Step attempts are queryable through the backend/client |
| Dependencies/order | Determined by replay order of the handler code |
| Result reuse | Yes, for completed steps |

### Crash-point analysis (what survives)

| Crash point | Outcome |
| --- | --- |
| Before a step starts | Replay reaches the step with no completed attempt → executes |
| During a step | Attempt incomplete → retried after lease expiry per policy; **possible concurrent duplicate** if the old worker is still alive after lease expiry |
| After a side effect, before result persistence | Step re-executes → **duplicate side effect** |
| After result persistence | Replay returns the persisted result → skipped |
| Between two steps | Completed steps skipped; next step executes |

This is genuine durable execution with **at-least-once step semantics**. Steps
that touch external systems must be idempotent. The framework does not say this
in the API docs surfaced to developers.

## 4. Control flow

Supported by ordinary code plus engine primitives: sequential steps,
conditional branching, parallel branches (`Promise.all`; the engine has an
`ExecutionFence` for stale parallel branches), fan-out/fan-in, dynamic loops,
nested workflows (`step.runWorkflow`), composition, conditional termination and
cancellation.

There is no Kwiva-specific DSL, and that is the right call: a DSL would add a
second programming model without a proven requirement.

## 5. Findings

| ID | Severity | Finding | Evidence |
| --- | --- | --- | --- |
| WF-01 | POSITIVE | Real durable execution with replay, memoized steps, leases, signals, schedules, deadlines and cancellation | `openworkflow` worker source; ADR-0140 |
| WF-08 | HIGH | Step side effects are at-least-once on crash/retry; no idempotency helper or warning in the Kwiva API | `execution.js` retry paths; `define-workflow.ts` |
| WF-09 | MEDIUM | Workflow input schema is forwarded as `unknown` and not surfaced in the Kwiva type system beyond the spec cast | `adapter.ts:64-73` |
| WF-10 | MEDIUM | The version string is stored but Kwiva provides no policy for selecting implementations by version | `define-workflow.ts:89-112` |
| WF-11 | MEDIUM | No per-workflow concurrency/throttle key exposed at the Kwiva layer | `define-workflow.ts` options |
| WF-12 | LOW | `idempotencyKey` and `deadlineAt` exist in the engine run options but are only reachable through the pass-through `OwRunOptions` | `client.d.ts:167-183` |
