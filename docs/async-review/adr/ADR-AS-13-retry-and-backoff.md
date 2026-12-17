# ADR-AS-13 — Retry and backoff

- **Status**: Proposed
- **Scope**: `@kwivajs/jobs`, `@kwivajs/events`

## Context

Jobs implement fixed/exponential backoff with jitter and a cap. Retries run
in-process; attempts are not persisted; all non-validation errors retry. A
separate event retry helper duplicates the logic.

## Problem

Retries are not durable, not classifiable and can multiply across workflow and job layers.

## Requirements

- One backoff implementation.
- Retryable vs permanent classification.
- Attempts persisted by the backend.
- Bounded release loops.
- No silent retry storms.

## Alternatives

1. Keep per-package retry logic.
2. A shared policy in core, enforced by the backend.
3. Delegate retries entirely to the backend.

## Decision

Option 2 with a backend assist:

- `computeBackoff()` in core is the only delay function.
- `retryOn`/error taxonomy decides retryability (`RetryableError`,
  `PermanentError`, `CancelledError`, `ValidationError`).
- Attempt transitions are persisted (`retry(id, delay)`), not slept in the worker.
- `JobReleaseError` has a bounded release budget.
- Nested workflow/job attempts carry a correlation id and documented retry
  budget guidance.

## Rationale

Sleeping in the worker wastes concurrency and loses state on crash. Classification prevents pointless retries.

## Trade-offs

- Backend round trips per retry.
- More configuration.

## Consequences

- Backoff is observable in job history.
- Permanent failures are terminal.

## Migration

Replace in-process sleep with backend retry; keep the same delay math.
