# ADR-AS-22 — Workflow compensation

- **Status**: Proposed
- **Scope**: `@kwivajs/workflows`

## Context

There is no compensation primitive. A handler uses `try/catch` and can run compensating steps manually, with no tracking of what completed.

## Problem

A failed multi-step workflow leaves partial state. Reverse-order compensation is easy to get wrong.

## Requirements

- Register compensations as steps complete.
- Run in reverse order on failure.
- Compensations are durable and retryable.
- Failures are recorded for manual intervention.
- No full saga engine in v1.

## Alternatives

1. App-level `try/catch` only.
2. A framework compensation helper.
3. A saga orchestration engine.

## Decision

Option 2: `useCompensation(step)` exposes `add(compensation)`. On handler
failure, registered compensations run in reverse order as durable steps, each
with its own retry policy and a persisted status. A failed compensation records
an inspectable manual-intervention entry. Option 3 is deferred.

## Rationale

The helper removes the common ordering mistake without introducing a new
execution model.

## Trade-offs

- Irreversible operations still need recorded intent.
- Compensation code duplicates business knowledge.

## Consequences

- Run history shows compensation status.
- Tests cover reverse order and failure.

## Migration

Additive helper.
