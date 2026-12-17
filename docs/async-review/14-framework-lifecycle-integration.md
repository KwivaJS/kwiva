# 14 — Framework Lifecycle, HTTP and ORM Integration

Status: Phase 14 output.

## 1. Application lifecycle

| Concern                   | Verified behavior                                                                                                  |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| Package initialization    | No worker, connection, scheduler or listener starts at import time                                                 |
| Event registration        | `installEventBus()` from config; `mountEventUnits()` after app context is ready                                    |
| Job registration          | No registry required for memory; pg-boss needs a `jobs` key map                                                    |
| Workflow registration     | `initWorkflows` then `registerWorkflows`                                                                           |
| Dependency initialization | Process-global singletons: bus, engine, cipher, outbox store, workflow runtime                                     |
| Worker startup            | `startAppRuntime` in `kwiva dev/serve`; `queue:work`; `workflows:work`                                             |
| Scheduler startup         | `startAppRuntime` when tasks exist and scheduler is not disabled                                                   |
| Workflow engine startup   | Only in `workflows:work` or when an app runtime registers definitions                                              |
| Resource disposal         | `stop()` on workers/scheduler; workflow backend `stop()`; bus `disposeEventBus()`; pg-boss disposer                |
| Graceful shutdown         | CLI traps SIGINT/SIGTERM; drains workers; workflow backend closes after workers                                    |
| Reinitialization          | `installEventBus()` disposes the previous bus; `initWorkflows()` disposes the previous runtime                     |
| Multiple app instances    | Not isolated in production (globals); tests isolate workflows via ALS and reset globals through `@kwivajs/testing` |

Import-time side effects found: **none that open I/O**. One lazy side effect:
`getEventBus()` installs a bus if the host has not. That is in-memory only.

## 2. HTTP integration

- HTTP handlers run inside `runWithAfterResponse` (`http/src/engine/pipeline.ts:266`,
  `fast-path.ts:110`, `pipeline/before-handle.ts:277`), so `afterResponse`
  tasks are queued and drained at the end of the request.
- `currentAuth()` / `currentContext()` are available during the request and are
  stored in ALS.
- Dispatching a job from a handler works; with `afterCommit` it defers to the
  transaction commit.
- **Not propagated** into events or jobs: tenant id, actor, correlation id,
  trace id, auth context. A job that needs them must capture them in the
  payload explicitly.
- **Request cancellation is not propagated**: if the client disconnects, an
  in-flight handler or after-response task is not aborted.
- Background execution after the response is only as durable as the process:
  after-response tasks are drained after the handler, not persisted. A crash
  loses them.
- `dispatchAfterResponse` is fire-and-forget: the dispatch id is not known to
  the caller and failures are logged by the after-response drain.

## 3. ORM integration

- Transactions: `@kwivajs/data` establishes the core ALS transaction scope,
  including savepoints; committed savepoint callbacks are adopted by the parent
  and rolled back savepoints drop theirs (`data/src/runtime/transaction.ts`).
- Jobs: `dispatch({ afterCommit })` registers `engine.enqueue` on commit and
  unique-key release on rollback. If the enqueue throws after COMMIT, the error
  is logged by `logFlushError` and the job is lost.
- Events: `afterCommit` uses a **separate** process-global hook that is never
  installed; events therefore deliver immediately inside transactions. Event
  listeners that write to the database run inside the caller's transaction when
  invoked synchronously.
- Model lifecycle: `@kwivajs/data` exposes `onModelEvent` for hooks
  (`data/src/tests/integration/model-events.integration.test.ts`). It is a
  separate bridge from `@kwivajs/events`; no automatic model→domain-event
  publication was found.
- Workflows: no ORM integration. A step can use the ambient database; it runs
  in the worker process, and the workflow engine's own writes are separate.
- Database connection selection inside durable workers: whatever the ambient
  global is in that process. There is no per-run connection or transaction.

## 4. Dependency injection

| Execution unit   | Context available                                            |
| ---------------- | ------------------------------------------------------------ |
| HTTP handler     | Full request context, auth, logger, services via app context |
| Event listener   | `AppContext` injected at mount + logger + bus + event        |
| Job handler      | Logger and payload only                                      |
| Workflow handler | Engine params (`input`, `step`, `version`, `run`) only       |
| Workflow step    | Same; no app context                                         |

Background execution does not require an HTTP request, which is correct. But
jobs and workflows cannot resolve scoped services through the framework; they
use imports and process globals. That makes "request-scoped dependency leaking
into a background job" unlikely, at the cost of no scoped lifecycle at all.

## 5. Findings

| ID   | Severity | Finding                                                                                                                    | Evidence                                       |
| ---- | -------- | -------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------- |
| X-13 | HIGH     | Request tenant/actor/trace context is not propagated to events or jobs                                                     | `job/definition.ts`; `define-event.ts`         |
| X-14 | HIGH     | Events ignore transaction state; listeners run inside the transaction and may write on rollback                            | doc 05                                         |
| X-15 | MEDIUM   | After-response background work is not durable across process exit                                                          | `core/async/after-response.ts`                 |
| X-16 | MEDIUM   | Request cancellation does not abort in-flight work                                                                         | no signal plumbing in HTTP pipeline            |
| X-17 | MEDIUM   | Jobs and workflows have no scoped DI; services come from globals/imports                                                   | `definition.ts`; `define-workflow.ts`          |
| X-18 | LOW      | Lazy `getEventBus()` creation is a hidden global side effect                                                               | `bus/install.ts:49-51`                         |
| X-19 | POSITIVE | Explicit initialization, savepoint-aware transaction callbacks, and per-request after-response scope are solid foundations | `data/runtime/transaction.ts`; `http` pipeline |
