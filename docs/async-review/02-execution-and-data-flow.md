# 02 — Execution and Data-Flow Trace

Status: Phase 2 output. Every path below was traced through the source files
named in each section. "Persisted" means written to durable storage; everything
else is process memory.

## 1. Event execution trace

Public entry points: `event.emit()`, `emit(event, data)` helper,
`bus.emit(event|name, payload)`.

| Step                   | Implementation                                                                                                                     | Package      | Persistence |
| ---------------------- | ---------------------------------------------------------------------------------------------------------------------------------- | ------------ | ----------- |
| 1. Contract definition | `defineEvent(options)` builds a frozen-ish object with a private registry                                                          | events       | none        |
| 2. Registration        | `mountEventUnits` calls `bus.register(event, name)` at boot                                                                        | events, core | none        |
| 3. Metadata resolution | **No metadata exists** beyond payload                                                                                              | —            | —           |
| 4. Construction        | Payload is a plain object supplied by the caller                                                                                   | —            | —           |
| 5. Validation          | `validateStandard(schema, data)` when `options.schema` is set; throws `ValidationError` before fan-out (`define-event.ts:150-159`) | events, core | none        |
| 6. Enrichment          | **None** (no id/timestamp/tenant/actor/correlation)                                                                                | —            | —           |
| 7. Serialization       | **None** — handlers receive the live object reference                                                                              | —            | —           |
| 8. Publication         | `event.emit` → `dispatchAll(registry.handlers(), data)`; bus adds middleware/pattern listeners first                               | events       | none        |
| 9. Listener resolution | Snapshot of priority-sorted handlers from the per-event registry (`subscribers.ts:78-92`)                                          | events       | none        |
| 10. Listener execution | Concurrent `Promise.all` for `emit`; sequential for `emitUntil`                                                                    | events       | none        |
| 11. Error handling     | First rejection wrapped as `KwivaError("INTERNAL")` or rethrown typed; other listener failures are discarded                       | events, core | none        |
| 12. Retry              | Listener-level only, and only for `queue`d listeners through `runWithRetry` (in-process)                                           | events       | none        |
| 13. Acknowledgement    | **No concept**                                                                                                                     | —            | —           |
| 14. Persistence        | **None**                                                                                                                           | —            | —           |
| 15. Completion/cleanup | Registry entries stay until `unsubscribe`/`forget`/bus disposal                                                                    | events       | none        |

Async boundaries: one per handler; `afterResponse` defers to the request scope
or a microtask. Error propagation: `emit` rejects on the first handler failure;
`queued`/after-response failures are logged by core's after-response drain and
lost.

## 2. Job execution trace

Public entry points: `dispatch(job, input, opts)`, `dispatchSync`,
`dispatchChain`, `dispatchBatch`, `startWorker(options)`.

| Step                    | Implementation                                                                   | Persistence       |
| ----------------------- | -------------------------------------------------------------------------------- | ----------------- |
| 1. Definition           | `defineJob(options)` freezes a definition; const is identity                     | none              |
| 2. Registration         | None needed in memory; pg-boss needs a `jobs` key registry to decode envelopes   | app config        |
| 3. Configuration        | queue/tries/backoff/timeout/unique/priority/afterCommit/encrypted                | none              |
| 4. Payload construction | Caller input                                                                     | none              |
| 5. Validation           | `validateJobInput` on dispatch and before each attempt                           | none              |
| 6. Dispatch             | `realDispatch` (`dispatch.ts:61-139`)                                            | engine            |
| 7. Queue selection      | `opts.queue ?? job.queue`; priority from call → job → connection                 | none              |
| 8. Serialization        | Memory engine stores the object; pg-boss mirror stores an envelope with `jobKey` | backend           |
| 9. Persistence          | `engine.enqueue` → memory Map or `boss.send`                                     | memory / Postgres |
| 10. Scheduling          | `runAt` from `delayMs`/`runAt`; `due(now)` filters                               | record field      |
| 11. Worker discovery    | Polling `startWorker`; no registry announcement                                  | none              |
| 12. Acquisition         | `engine.due(now)` + in-process `claimRecord`                                     | none              |
| 13. Locking/reservation | Process-local claim `WeakMap`; pg-boss lock only via unused `lease()`            | none / Postgres   |
| 14. Execution           | `executeWithRetry` → `runAttempt` → `executeJobOnce` → middleware → handler      | none              |
| 15. Retry               | In-process sleeps with backoff/jitter; attempt not persisted                     | none              |
| 16. Failure             | `settleFailure`: engine `fail`/`complete`, failed registry, `onFailure`          | memory registry   |
| 17. Completion          | `settleSuccess`: `ack`/`complete`, unique settle, `onSuccess`                    | backend           |
| 18. Cleanup             | Claim released in `finally`; record removed by engine                            | backend           |

## 3. Workflow execution trace

Public entry points: `defineWorkflow(...).start()`, `.schedule()`,
`initWorkflows`, `startWorker`, `sendWorkflowSignal`, `cancelWorkflowRun`.

| Step                   | Implementation                                                                                        | Persistence     |
| ---------------------- | ----------------------------------------------------------------------------------------------------- | --------------- |
| 1. Definition          | `defineWorkflow(options, handler)` → OpenWorkflow spec + fn                                           | none            |
| 2. Registration        | `registerWorkflows` → `client.implementWorkflow(spec, fn)`                                            | runtime map     |
| 3. Trigger             | `client.runWorkflow(spec, input, options)`                                                            | backend         |
| 4. Execution instance  | OpenWorkflow `workflow_runs` row                                                                      | Postgres/PGLite |
| 5. Initial state       | Run row with input, status, availableAt                                                               | backend         |
| 6. Step resolution     | Replay walks the handler; each `step.run` consults step history                                       | backend read    |
| 7. Step execution      | OpenWorkflow creates a step attempt, runs the function, persists output                               | backend         |
| 8. Result persistence  | Step attempt output stored; replay returns it without re-running                                      | backend         |
| 9. Retry/recovery      | Step retry policy, workflow retry policy, lease expiry, `rescheduleWorkflowRunAfterFailedStepAttempt` | backend         |
| 10. Timed waits        | `step.sleep` → `SleepSignalError` parks the run with `availableAt`                                    | backend         |
| 11. Event waits        | `step.waitForSignal` → signal-wait step context; `sendSignal` wakes matching runs                     | backend         |
| 12. Branching/parallel | Ordinary TypeScript control flow inside the handler; parallel branches are fenced by the engine       | backend         |
| 13. Compensation       | **No framework primitive**; app-level `try/catch` inside the handler                                  | app             |
| 14. Completion         | `completeWorkflowRun` writes output and status                                                        | backend         |
| 15. Failure            | `failWorkflowRun` retries or marks failed per policy                                                  | backend         |
| 16. Cancellation       | `client.cancelWorkflowRun(id)` → `cancelWorkflowRun`                                                  | backend         |
| 17. History/cleanup    | OpenWorkflow tables; retention not configured by Kwiva                                                | backend         |

## 4. Diagrams

### 4.1 Event publication and listener execution

```mermaid
sequenceDiagram
  participant App
  participant Bus as EventBus
  participant MW as Middleware
  participant Ev as KwivaEvent
  participant Reg as SubscriberRegistry
  participant L1 as Listener A
  participant L2 as Listener B
  App->>Bus: emit(event, payload)
  Bus->>MW: chain(envelope)
  MW->>Bus: next()
  Bus->>Ev: emit(payload)
  Ev->>Ev: validate(schema)
  Ev->>Reg: handlers()
  Reg-->>Ev: [A, B] priority-sorted
  par concurrent fan-out
    Ev->>L1: handler(data)
    Ev->>L2: handler(data)
  end
  L1-->>Ev: settle
  L2-->>Ev: settle / reject
  Ev-->>Bus: resolve or first rejection
  Bus-->>App: resolve/reject
```

### 4.2 Job dispatch and worker execution

```mermaid
sequenceDiagram
  participant App
  participant D as dispatch()
  participant E as QueueEngine
  participant W as startWorker
  participant X as executeWithRetry
  participant H as handler
  App->>D: dispatch(job, input)
  D->>D: validateJobInput
  D->>E: enqueue(record)
  E-->>D: record id
  D-->>App: id
  loop poll
    W->>E: due(now)
    E-->>W: runnable records
    W->>W: claimRecord(id)
    W->>X: executeWithRetry(job, input)
    X->>H: executeJobOnce → handler
    H-->>X: result / throw
  end
  alt success
    W->>E: ack/complete(id)
  else exhausted
    W->>E: fail(id)
  end
```

### 4.3 Job retry and failure

```mermaid
flowchart TD
  A[Attempt N] --> B{Outcome}
  B -->|ok| C[emit processed]
  C --> D[settleSuccess: ack, unique, onSuccess]
  B -->|JobReleaseError| E[emit retrying, sleep releaseMs, same attempt]
  E --> A
  B -->|ValidationError| F[emit failed]
  B -->|last attempt| F
  B -->|retryable| G[computeBackoffDelay]
  G --> H[emit retrying, sleep]
  H --> A2[Attempt N+1]
  A2 --> A
  F --> I[settleFailure: fail engine]
  I --> J[recordFailed in memory]
  J --> K[onFailure hook]
```

### 4.4 Workflow initialization

```mermaid
sequenceDiagram
  participant App
  participant R as runtime
  participant B as Backend
  participant C as OpenWorkflow client
  participant W as Worker
  App->>R: initWorkflows(section, {pglite})
  R->>R: validateWorkflowsConfig
  R->>B: createBackend (Postgres | PGLite facade)
  B-->>R: backend
  R->>C: new OpenWorkflow({backend})
  App->>R: registerWorkflows(definitions)
  R->>C: implementWorkflow(spec, fn)
  App->>R: startWorker({concurrency})
  R->>W: new Worker(...)
  W->>B: start polling
```

### 4.5 Workflow step execution

```mermaid
flowchart TD
  A[Worker claims run] --> B[Replay handler from start]
  B --> C[step.run name]
  C --> D{Step attempt in history?}
  D -->|completed| E[Return persisted output]
  E --> B2[Continue replay]
  D -->|not completed| F[Create step attempt]
  F --> G[Execute user function]
  G -->|success| H[Persist output, mark completed]
  H --> B2
  G -->|failure| I[Persist error, apply step retry policy]
  I -->|retry| J[Park run availableAt]
  I -->|terminal| K[Fail run or workflow retry policy]
  B2 --> L{Handler returned?}
  L -->|yes| M[Complete run with output]
  L -->|sleep| N[Park run with resumeAt]
  L -->|wait signal| O[Park run in signal-wait context]
```

### 4.6 Workflow recovery

```mermaid
sequenceDiagram
  participant W1 as Worker A (crashed)
  participant DB as Backend
  participant W2 as Worker B
  W1->>DB: claim run (lease)
  Note over W1: process dies mid-step
  W2->>DB: claim work after lease expiry
  DB-->>W2: run row
  W2->>DB: list step attempts
  W2->>W2: replay handler
  W2->>DB: reuse completed steps
  W2->>DB: retry/complete in-flight step
```

### 4.7 Workflow cancellation

```mermaid
sequenceDiagram
  participant App
  participant C as Client
  participant DB as Backend
  participant W as Worker
  App->>C: cancelWorkflowRun(id)
  C->>DB: cancelWorkflowRun(id)
  DB-->>C: run status canceled
  alt worker currently replaying
    W->>DB: next step attempt write
    DB-->>W: run no longer active
    W->>W: abort branch / stop
  end
  Note over DB: finishedAt set, workerId cleared
```

### 4.8 Database transaction and event publication

```mermaid
sequenceDiagram
  participant App
  participant T as @kwivajs/data transaction
  participant ALS as core transaction ALS
  participant Ev as @kwivajs/events
  participant DDB as Database
  App->>T: transaction(fn)
  T->>ALS: runInTransaction(id)
  App->>DDB: business write
  App->>Ev: emit(event) with afterCommit
  Ev->>ALS: transactionHook(callback)
  Note over Ev: hook is never installed in production code
  Ev->>Ev: runAfterCommit returns false → deliver immediately
  App->>T: fn returns
  T->>DDB: COMMIT
  T->>ALS: flushTransactionCommit()
  Note over ALS: callbacks would run here if registered
```

### 4.9 Application startup and shutdown

```mermaid
sequenceDiagram
  participant Boot as kwiva dev/serve/work
  participant Cfg as applyConfigSections
  participant Bus as events
  participant Jobs as jobs
  participant Wf as workflows
  Boot->>Cfg: load src/config/*
  Cfg->>Bus: installEventBus()
  Cfg->>Jobs: validate jobs config / custom install (pg-boss)
  Boot->>Bus: mountEventUnits(registry, ctx)
  alt workflows:work
    Boot->>Wf: initWorkflows + registerWorkflows
    Boot->>Wf: startWorker()
  end
  Boot->>Jobs: startWorker / startScheduler (if app starts them)
  Note over Boot: SIGINT/SIGTERM
  Boot->>Jobs: worker.stop() (drain in-flight)
  Boot->>Wf: worker.stop() then backend.stop()
  Boot->>Bus: disposeEventBus()
  Boot->>Jobs: engine.stop() (pg-boss)
```

## 5. Cross-trace observations

1. **In-memory is the shared substrate** for events, jobs metadata, locks,
   batches, failures and worker claims. Only pg-boss and OpenWorkflow persist.
2. **Serialization boundaries are weak**: memory jobs and outbox records carry
   live object references; pg-boss requires a `jobKey` registry.
3. **Retries are executed by the worker process**, not by the durable backend,
   for jobs; workflow retries are executed by the engine.
4. **The events→jobs bridge is injected globally**, not composed at boot in the
   framework or examples.
5. **The transaction→event bridge exists in core but is not connected** in
   production wiring for events; jobs connect to it directly.
6. Event delivery has **no persistence step at all**, so the classic
   "commit succeeded, publication failed" gap is fully open.
