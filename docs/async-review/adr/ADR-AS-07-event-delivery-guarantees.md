# ADR-AS-07 — Event delivery guarantees

- **Status**: Proposed
- **Scope**: `@kwivajs/events`

## Context

Delivery claims are currently implicit. `emit` resolves when listeners settle,
but nothing is persisted.

## Problem

Consumers cannot reason about duplicates, loss or ordering.

## Requirements

- One documented table of guarantees.
- No exactly-once claim without end-to-end proof.
- Clear separation of publication, execution and side effects.

## Alternatives

1. Best effort everywhere.
2. At-least-once everywhere.
3. Per-delivery-class guarantees.

## Decision

Option 3:

| Path                | Guarantee                                            |
| ------------------- | ---------------------------------------------------- |
| `emit` (local)      | At-most-once, awaited in-process                     |
| `emitAsync`         | At-most-once, best effort                            |
| `publish` (durable) | At-least-once publication                            |
| Durable + inbox     | Effectively-once processing for idempotent consumers |
| Ordered partition   | Per-key order, no global order                       |

Exactly-once end-to-end is explicitly out of scope.

## Rationale

Honest guarantees prevent silent correctness assumptions.

## Trade-offs

- At-least-once requires idempotency work from consumers.

## Consequences

- Documentation and tests must assert the table.
- Handler authors are told that side effects can repeat.

## Migration

Existing local emissions keep at-most-once semantics.
