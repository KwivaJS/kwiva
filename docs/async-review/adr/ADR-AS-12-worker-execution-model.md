# ADR-AS-12 — Worker execution model

- **Status**: Proposed
- **Scope**: `@kwivajs/jobs`

## Context

The worker polls `due()`, claims in a process-local `WeakMap`, runs retries
in-process, and drains on stop. Durable leases exist but are unused.

## Problem

Multiple workers are not safe across processes, crashed jobs are not recovered, and shutdown cannot stop a running retry chain.

## Requirements

- Multi-process safety.
- Crash recovery.
- Bounded concurrency per worker and per queue.
- Cancellation and graceful shutdown.
- Independent worker deployment.

## Alternatives

1. Keep in-process claims.
2. Use backend leases only.
3. Leases plus heartbeat, fencing and abort.

## Decision

Option 3:

- Reserve through the backend (`reserve`/`lease`).
- Heartbeat at less than half the lease; extend.
- `AbortSignal` per attempt; cooperative cancel, then forced release after a
  grace period.
- Fencing token or attempt identity on completion so a stale worker cannot
  complete a re-leased job.
- Settlement in `finally`.
- Per-queue concurrency pools; optional distributed limits via the backend.
- Shutdown: stop reserving, abort or drain within `shutdownGraceMs`, release the rest.
- Workers run in-process or as a separate `queue:work` process.

## Rationale

Leases without heartbeat and fencing still allow duplicates; all three are
needed for a defensible at-least-once model.

## Trade-offs

- More backend round trips.
- Handlers must cooperate with abort.

## Consequences

- Duplicate execution remains possible during lease overlap; idempotency is required.

## Migration

Replace the poll loop; keep the existing option names where they map.
