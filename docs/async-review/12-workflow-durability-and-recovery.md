# 12 — Workflow Durability, Waiting and Recovery

Status: Phase 12 output.

## 1. Workflow state

The engine persists (fields observed in the backend types and the in-memory
backend projection, `packages/workflows/src/engine/memory-backend.ts`):

**Run**: `id`, `workflowName`, `version`, `status` (`pending | running |
completed | failed | canceled`), `idempotencyKey`, `config`, `context`, `input`,
`output`, `error`, `attempts`, parent step-attempt references, `workerId`,
`availableAt`, `deadlineAt`, `startedAt`, `finishedAt`, `createdAt`,
`updatedAt`, optional `workflowScheduleId`, `namespaceId`.

**Step attempt**: `id`, `workflowRunId`, `stepName`, `stepIndex`, `kind`,
`status`, `config`, `context`, `output`, `error`, child workflow references,
`startedAt`, `finishedAt`, `createdAt`, `updatedAt`.

Kwai does not add tenant, actor, correlation or trace fields to either record.

### Atomicity and concurrent execution

- State transitions are backend operations (`claimWorkflowRun`,
  `completeWorkflowRun`, `failWorkflowRun`, `sleepWorkflowRun`, …).
- Postgres claims are expected to be conditional updates under a lease, but the
  exact SQL was **not verified** in this audit.
- The in-memory test backend is a plain `Map` with no compare-and-swap; it is
  only used by tests.
- The execution fence protects stale parallel branches inside one worker
  process, not two workers racing on the same run.

## 2. Durable waits

Represented as persisted state, not a held worker:

| Wait | Mechanism |
| --- | --- |
| Sleep/delay | `SleepSignalError` with `resumeAt`; run parked |
| Wait until timestamp | Same, absolute resume time |
| Wait for event/signal | Signal-wait step context; run parked until `sendSignal` |
| Wait for external callback | Via signal (webhook handler calls `sendWorkflowSignal`) |
| Wait for human approval | Via signal |
| Wait for multiple conditions | App code / multiple waits |
| Timeout while waiting | Step/run deadline support in the engine |
| Cancellation while waiting | `cancelWorkflowRun` marks the run canceled |

This is the correct durability model: waiting workflows consume no worker slot.

## 3. Replay and recovery

| Scenario | Behavior |
| --- | --- |
| Process restart | Runs remain in the backend; workers re-claim after lease |
| Worker restart | Same |
| Application restart | Same, as long as the backend survives |
| Workflow recovery | Replay from step history |
| Step replay | Completed steps are skipped |
| Execution replay | Handler code re-runs; side effects outside steps repeat |
| Checkpoint recovery | Step attempts are the checkpoints |
| Duplicate execution | Possible while a lease expires but the old worker still runs |
| Workflow version change | Run stores `version`; whether the engine dispatches to a version-specific implementation was **not verified** |
| Failed step recovery | Step retry policy, then workflow retry policy |
| Interrupted execution | Lease expiry → re-claim |
| Stale leases | Reclaimable after `leaseDurationMs` (default 30 s in Kwiva config) |

Guarantees that can be defended: **durable run state, at-least-once step
execution, replay-based step memoization, parked waits, lease-based recovery.**
Not defendable: exactly-once step execution, exactly-once external side
effects, or isolation between tenants.

## 4. Compensation and sagas

There is **no compensation primitive** in Kwiva or in the surfaced engine API.
A developer writes `try/catch` inside the handler and compensates with more steps.
Consequences:

- Compensation steps are themselves durable and retryable, which is good.
- There is no reverse-order tracking of completed steps, no partial
  compensation state, no compensation failure policy, no manual-intervention
  path.
- Irreversible operations (payment capture, email sent) have no recorded
  intent.

Recommendation: provide a small app-level `compensate()` helper in v1
(register compensations alongside steps; run in reverse on failure), but do not
build a saga engine. Full saga orchestration is DEFER.

## 5. Findings

| ID | Severity | Finding | Evidence |
| --- | --- | --- | --- |
| WF-13 | HIGH | No tenant/actor/correlation metadata on runs or steps; no isolation | `memory-backend.ts` run/step shapes |
| WF-14 | HIGH | Version selection semantics are unverified and undocumented; in-flight runs may replay against changed code | `define-workflow.ts`; ADR-0140 D3/D5 |
| WF-15 | MEDIUM | Duplicate execution possible during lease expiry overlap | lease model |
| WF-16 | MEDIUM | No compensation/saga support | `define-workflow.ts` |
| WF-17 | MEDIUM | No retention or cleanup policy for run/step history | no config field |
| WF-18 | MEDIUM | Postgres claim SQL and concurrent-claim behavior not verified by tests in Kwiva | ADR-0140: integration tests are a deployment concern |
| WF-19 | POSITIVE | Durable waits are persisted, not worker-held | `execution.js` sleep/signal contexts |
