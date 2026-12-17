# 13 — Cross-Package Integration

Status: Phase 13 output.

## 1. Event → job integration

The only bridge is `ListenerQueueDriver`
(`packages/events/src/listener/queue-driver.ts`): a process-global function that
receives `{ name, eventName, payload, queue, attempt, run }` for a queued
listener.

Verified state:

- `defineListener({ queue })` calls the driver when installed, otherwise falls
  back to `afterResponse` + in-process retry.
- **No framework boot code or example installs the driver.** No `@kwivajs/*`
  package imports both events and jobs to wire it.
- The payload is mapped 1:1; **no event metadata** is propagated (there is
  none), and no tenant/actor/trace context is added.
- Duplicate events are not deduplicated; a job would be enqueued per delivery.
- Dispatch failures surface only if the driver returns a promise (the code
  `Promise.resolve`s the driver result, so a rejected enqueue rejects the
  emission).
- Retry semantics become the job's (`tries`, `backoff`), but the in-process
  fallback uses its own fixed/exponential helper.

Conclusion: an event listener _can_ enqueue a job safely only if the driver is
wired and the job is idempotent. Today the bridge is a seam, not a feature.

## 2. Event → workflow integration

**Absent.** There is no trigger definition, no event matching, no payload
mapping, and no tenant/actor/correlation propagation. ADR-0140 D6 explicitly
defers it. A user can hand-write a listener that calls `workflow.start()`, but:

- duplicate events start duplicate runs unless the caller passes an
  `idempotencyKey` (available only through the pass-through run options);
- the listener's failure is not retried durably;
- the workflow cannot be triggered if the events process and workflow process
  are separate.

## 3. Job → workflow integration

Supported only by composition:

- A workflow step may call `dispatch()` from `@kwivajs/jobs` (ADR-0140 D6).
- A job handler may import the workflow runtime and start a workflow, but job
  handlers receive no `AppContext` and the workflow runtime is process-global.
- The scheduler dispatches tasks as jobs; workflows have their own schedule
  system inside OpenWorkflow.

Nested retry hazard (verified by design, not by a failing test):

1. A workflow step dispatches a job, the job succeeds, then the step fails
   before its result is persisted.
2. The step retries and dispatches the job again → **duplicate job**.
3. The job itself retries up to `tries` → **multiplication** of attempts.
4. `JobReleaseError` loops can extend the step duration beyond its lease.

There is no shared attempt budget, no idempotency key linking the step attempt
to the job, and no circuit breaker. A retry storm is possible when a step with
`maximumAttempts: 10` dispatches a job with `tries: 5`.

## 4. Workflow → event integration

A handler can import `emit` and publish events, but:

- Events emitted **outside** `step.run` replay on every resume → duplicate
  emissions.
- Events emitted **inside** `step.run` are memoized with the step result, but
  the event bus is in-process: if the process dies after the step commits, the
  event is never delivered.
- There is no outbox, no event publication after successful steps, and no
  compensation event protocol.
- Workflow completion does not publish any event.

## 5. Architectural boundaries

| Concept              | Intended               | Current reality                                       |
| -------------------- | ---------------------- | ----------------------------------------------------- |
| Events               | communication contract | in-process emitter, no envelope or durability         |
| Jobs                 | execution unit         | in-process queue by default, durable adapter optional |
| Workflows            | orchestration unit     | durable engine owned by OpenWorkflow                  |
| Queue                | execution mechanism    | memory Map / pg-boss mirror                           |
| Workflow persistence | durability mechanism   | OpenWorkflow tables                                   |
| Realtime             | delivery mechanism     | HTTP websocket bridge fed by broadcast metadata       |

Responsibility deviations found:

1. `@kwivajs/jobs` owns the only outbox, although reliable **event** publication
   is the missing capability.
2. `@kwivajs/events` owns a retry loop (`listener/retry.ts`) that duplicates what
   the job engine already does.
3. `@kwivajs/workflows` owns a schedule mechanism while `@kwivajs/jobs` owns
   another; neither is distributed.
4. The scheduler wraps tasks as ad-hoc jobs, so task identity and failure
   history are lost in the job record.

## 6. Findings

| ID   | Severity | Finding                                                                         | Evidence                                        |
| ---- | -------- | ------------------------------------------------------------------------------- | ----------------------------------------------- |
| X-01 | HIGH     | Events→jobs bridge is an unwired global seam with no metadata propagation       | `queue-driver.ts`; repo grep                    |
| X-07 | HIGH     | Events→workflows is entirely absent                                             | ADR-0140 D6                                     |
| X-08 | HIGH     | Nested workflow-step × job retries can multiply executions; no idempotency link | `run-attempt.ts`; `execution.js` retry paths    |
| X-09 | HIGH     | Workflow-generated events can duplicate on replay or be lost after commit       | replay model + in-process bus                   |
| X-10 | MEDIUM   | Outbox lives in jobs while its needed consumer is events                        | `jobs/src/queue/outbox.ts`                      |
| X-11 | MEDIUM   | Two independent schedulers with different guarantees                            | `schedule/scheduler.ts`; OpenWorkflow schedules |
| X-12 | POSITIVE | The package graph stays acyclic and the boundaries are conceptually sound       | `package.json` files; Mermaid graph in doc 00   |
