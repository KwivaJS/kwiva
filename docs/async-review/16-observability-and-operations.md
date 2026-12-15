# 16 — Observability and Operations

Status: Phase 16 output.

## 1. Event observability

| Capability | Current |
| --- | --- |
| Publication log | None (no log on `emit`) |
| Delivery status | None |
| Listener execution status | Only failures surfaced by `emit`; concurrent non-first failures dropped |
| Event latency | None |
| Event failures | Pattern-handler failures logged; after-response failures logged by core; others propagate |
| Retry attempts | Only in-process retry helper, not visible |
| Event correlation | No IDs |
| Replay history | None |
| Consumer processing state | None |

## 2. Job observability

| Capability | Current |
| --- | --- |
| Job status | Pending only in the engine; terminal failures in the in-memory registry; no per-record status |
| Queue depth | `queueMetrics().pending/pendingByQueue` (live snapshot) |
| Queue latency | Not measured |
| Execution latency | Not measured |
| Retry count | Emitted per attempt (`retrying` event) but not persisted/aggregated |
| Failure rate | Counters in live worker stats only |
| Scheduled jobs | `schedule:list` shows tasks and next run from code |
| Stalled jobs | Not detected |
| Worker health | In-process stats; no endpoint |
| Worker utilization | `inFlight`/`workers` snapshot only |
| Job history | None |
| Job inspection | Functions in-process; `queue:failed` only sees the current process registry |
| Manual retry | `retryFailed`, `queue:retry` (same process) |
| Job cancellation | Not available for pending records |

## 3. Workflow observability

| Capability | Current |
| --- | --- |
| Execution history | Persisted in OpenWorkflow tables (runs, step attempts) |
| Workflow status | Queryable through the engine client/backend; no Kwiva command |
| Current step | Step attempts in backend |
| Step duration | `startedAt`/`finishedAt` persisted |
| Failed steps | Persisted error |
| Retry history | Attempt counts and step attempts |
| Waiting workflows | `availableAt` + signal-wait context in backend |
| Stuck workflows | Detectable only by querying the backend |
| Workflow latency | Not instrumented |
| Cancellation | `cancelWorkflowRun` |
| Replay | `rerunWorkflowRun(id, { fromStep })` |
| Compensation status | Not modeled |

## 4. Distributed tracing

No trace propagation exists across any boundary:

- No correlation or causation IDs on events.
- No trace context on job records or execution context.
- No trace context on workflow run context.
- No OpenTelemetry bridge in Kwiva, although OpenWorkflow ships its own telemetry module (`openworkflow/dist/telemetry.js`) that Kwiva does not configure.
- Trace context cannot survive serialization, delay, restart or replay because it is never captured.

## 5. Operational interfaces

Present: `queueMetrics`, job lifecycle events, failed-job functions, `queue:work`, `queue:failed`, `queue:retry`, `schedule:list`, `schedule:run`, `schedule:work`, `workflows:work`, workflow client operations.

Missing: health endpoint, persisted queue/job inspector, workflow inspector command, dead-letter inspection, stalled-job detection, per-tenant dashboards, replay of events, audit log.

Recommended split:

- **Framework packages**: metrics/tracing hooks, inspector read APIs, health snapshots, durable stores.
- **Dashboard/ops tooling**: `kwiva queue:*`, `kwiva workflows:*` inspection commands and a future panel package.

## 6. Findings

| ID | Severity | Finding | Evidence |
| --- | --- | --- | --- |
| OBS-01 | HIGH | No trace/correlation context across events, jobs or workflows | `definition.ts`; `define-event.ts`; `memory-backend.ts` |
| OBS-02 | HIGH | No persisted job status/history; operational state is lost with the process | `engine.ts`; `failed/registry.ts` |
| OBS-03 | HIGH | No event delivery observability or consumer state | events package |
| OBS-04 | MEDIUM | Metrics are in-process snapshots only; no export, latency percentiles or queue age | `queue/metrics.ts` |
| OBS-05 | MEDIUM | No worker health endpoint or stalled-job detection | `worker.ts` |
| OBS-06 | MEDIUM | No workflow inspection command in the CLI | `commands/workflows.ts` only runs a worker |
| OBS-07 | MEDIUM | Job lifecycle events are process-local callbacks, not an event stream | `events/job-events.ts` |
| OBS-08 | POSITIVE | Structured logging is consistent and the metrics snapshot surface is a good base | `queue/metrics.ts`; evlog |
