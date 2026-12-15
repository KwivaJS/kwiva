# ADR-AS-24 — Observability and tracing

- **Status**: Proposed
- **Scope**: all three packages

## Context

Logs are structured and metrics are in-process snapshots. There is no trace propagation, no persisted job status and no event delivery visibility.

## Problem

Operators cannot answer "where did this event/job/run go, and how long did it take?" across process boundaries.

## Requirements

- Correlation across HTTP → event → job → workflow step.
- Histories that survive restarts.
- Metrics for depth, age, latency, failures and relay lag.
- Health.
- No payload logging by default.

## Alternatives

1. Logs only.
2. Structured logs plus persisted state and metrics.
3. Full OpenTelemetry-first instrumentation.

## Decision

Option 2 with an OTel bridge as an optional adapter:

- `traceId`/`correlationId` in the execution metadata, propagated through envelopes and records.
- Persisted job/run/step records are the source of inspection truth.
- Metric hooks: queue depth/age, attempts, failures, worker in-flight, outbox/inbox lag, workflow status counts.
- Health: backend, worker, scheduler leadership, relay lag.
- CLI inspector; dashboard later.
- Logs keep structured fields; payloads are omitted.

## Rationale

Persisted state plus correlation answers operational questions even without an external tracing backend.

## Trade-offs

- Storage growth.
- Instrumentation overhead.

## Consequences

- Every background record carries trace fields.
- Tests assert propagation.

## Migration

Additive fields and hooks.
