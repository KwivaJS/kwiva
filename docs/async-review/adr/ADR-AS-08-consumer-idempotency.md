# ADR-AS-08 — Consumer idempotency

- **Status**: Proposed
- **Scope**: `@kwivajs/events`, `@kwivajs/data`

## Context

At-least-once delivery means duplicates. There is no inbox or consumer state.

## Problem

How does a consumer process an event once without claiming exactly-once?

## Requirements

- Duplicate detection per consumer.
- Survive restarts.
- Replayable deliberately.
- Same-transaction marking where the consumer's own writes allow it.

## Alternatives

1. Require every handler to be idempotent with no framework help.
2. Dedupe in memory.
3. A persisted inbox table.

## Decision

Option 3: `event_inbox(consumer, event_id, status, attempts, last_error,
processed_at)` with `UNIQUE(consumer, event_id)`. Insert-on-consume; a duplicate
skips. Mark processed in the same transaction as the consumer's database writes
when possible; otherwise document the at-least-once window and require an
idempotent handler. Retention and replay are per-consumer configuration.

## Rationale

A persisted inbox is the standard, minimal way to make redelivery safe.

## Trade-offs

- One write per event per consumer.
- Inbox growth needs retention.
- External side effects still need their own idempotency keys.

## Consequences

- Listener option `idempotency: "event"`.
- Replay is an explicit admin operation that clears inbox rows.

## Migration

Additive; consumers opt in.
