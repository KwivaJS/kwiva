# ADR-AS-14 — Job idempotency

- **Status**: Proposed
- **Scope**: `@kwivajs/jobs`

## Context

`unique` dedupes pending dispatches in memory. Retries can repeat handler side effects. `ctx.id` is stable per queue record but no idempotency key is exposed.

## Problem

What does the framework guarantee about duplicate execution or duplicate dispatch?

## Requirements

- A stable key across retries and redeliveries.
- Dispatch dedupe where requested.
- No false exactly-once claim.
- Handler-level effect protection possible.

## Alternatives

1. Nothing; docs only.
2. Framework-enforced exactly-once (impossible across external effects).
3. Stable idempotency key + optional dispatch dedupe + inbox-style effect keys.

## Decision

Option 3:

- `idempotencyKey(input)` on the definition; exposed as `ctx.idempotencyKey`.
- `unique` dedupes pending records through a durable store.
- The handler remains responsible for guarding external effects with the key
  (for example an insert-on-conflict ledger).
- The framework does not claim exactly-once execution.

## Rationale

The only honest guarantee is a stable identity plus at-least-once delivery; effect idempotency must live where the effect lives.

## Trade-offs

- Handler boilerplate.
- Keys must be chosen carefully (tenant-scoped).

## Consequences

- Documentation includes an idempotent-handler pattern.
- Tests verify duplicate dispatch and redelivery.

## Migration

Additive; `unique` moves to the durable store.
