# ADR-AS-19 — Workflow durability

- **Status**: Proposed
- **Scope**: `@kwivajs/workflows`

## Context

OpenWorkflow replays a handler from the beginning, memoizes completed steps and parks sleeps/signal waits. Kwiva exposes the step API unchanged.

## Problem

What durability can Kwiva promise, and what must developers do?

## Requirements

- Completed steps never re-run.
- Progress survives crashes and restarts.
- Side effects are acknowledged as at-least-once.
- Waiting does not consume a worker.

## Alternatives

1. Ordinary async functions with a database record.
2. Job chains.
3. Replay-based durable execution (current).

## Decision

Option 3:

- Every non-deterministic or side-effecting operation lives in `step.run`.
- Step completion is persisted; replay returns the recorded output.
- Waits are persisted state (`sleep`, signal wait), not a held worker.
- A step can execute more than once on crash/retry; Kwiva documents this and
  provides idempotency guidance (`run.id + step name`).
- No exactly-once claim.

## Rationale

This is the only model that resumes reliably after a crash without repeating completed work; at-least-once for the in-flight step is inherent.

## Trade-offs

- Determinism discipline.
- JSON-serializable outputs.

## Consequences

- Code review must check that side effects are inside steps.
- Tests cover crash-after-side-effect scenarios.

## Migration

Documentation and lint guidance only.
