# ADR-AS-06 — Transactional outbox

- **Status**: Proposed
- **Scope**: `@kwivajs/events`, `@kwivajs/jobs`, `@kwivajs/data`

## Context

A business write and an event publication are separate operations. An
after-commit callback is in memory: a crash between COMMIT and delivery loses
the event. Kwiva's only outbox is job-shaped and memory-backed.

## Problem

How does a committed event survive a crash and get delivered exactly as many
times as the relay can guarantee?

## Requirements

- Atomic with the business transaction.
- Serializable record.
- Retryable relay with backoff and dead-letter.
- No SQL in `@kwivajs/events`; no events import in `@kwivajs/jobs`.
- Per-aggregate ordering available.

## Alternatives

1. After-commit in-memory callback.
2. External broker transaction (not possible without 2PC).
3. Outbox table + relay.

## Decision

Option 3:

- `@kwivajs/events` owns the envelope and the `EventOutboxStore`/relay contracts.
- `@kwivajs/data` owns the `event_outbox` SQL implementation and migration.
- `@kwivajs/jobs` runs the relay through an injected event source, as a durable
  scheduled job.
- Relay marks delivered only after publication; failure backs off and
  eventually dead-letters.
- Ordering by a partition key (aggregate or tenant).

## Rationale

The outbox is the only mechanism that makes "committed but not published"
impossible without 2PC.

## Trade-offs

- One extra write per integration event.
- At-least-once publication requires consumer dedupe.
- Polling adds latency.

## Consequences

- Exactly-once is not claimed.
- Outbox growth needs cleanup/retention.

## Migration

`publish()` is additive; `afterCommit` remains for local events with documented
crash semantics.
