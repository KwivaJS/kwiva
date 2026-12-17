# ADR-AS-16 — Concurrency and rate limiting

- **Status**: Proposed
- **Scope**: `@kwivajs/jobs`

## Context

Worker concurrency is process-local. `throttle` uses an in-memory fixed window and `withoutOverlap` an in-memory map. Effective limits multiply by worker count.

## Problem

Configured limits do not hold across processes, and there is no per-queue, per-job or per-tenant control.

## Requirements

- Enforce limits across workers where configured.
- Per-worker, per-queue, per-key and per-tenant scopes.
- Fairness and starvation policy.
- No broker required.

## Alternatives

1. Local only (current).
2. Backend counters and locks.
3. A dedicated rate-limit service.

## Decision

Option 2: the backend provides atomic counters/locks for global, per-key and
per-tenant limits; per-worker and per-queue pools stay local. v1 uses fixed
windows for throttle and keyed locks for overlap; sliding-window/token-bucket is
deferred. Fairness: round-robin across queues when configured, otherwise
priority with documented starvation.

## Rationale

The database is already present and can enforce limits atomically; a new service is unjustified.

## Trade-offs

- A database round trip per gated execution.
- Contention at high throughput.

## Consequences

- Effective limit equals configured limit.
- Tests run two workers against one backend.

## Migration

Move throttle/overlap state to the backend when a durable engine is configured; keep memory for tests.
