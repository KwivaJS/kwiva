# ADR-AS-18 — Workflow execution engine

- **Status**: Proposed
- **Scope**: `@kwivajs/workflows`

## Context

Durability is delegated to `openworkflow@0.12.0` (ADR-0140). Alternatives are a Kwiva-owned engine, Temporal, Inngest or a Postgres-backed workflow engine such as Hatchet.

## Problem

Should Kwiva own durable workflow execution?

## Requirements

- Durable replay, waits, signals, cancellation, recovery.
- Bun-compatible.
- No new infrastructure category in v1.
- Replaceable behind `@kwivajs/workflows`.

## Alternatives

1. Keep OpenWorkflow.
2. Build a Kwiva engine.
3. Temporal/Inngest as an external service.
4. Hatchet or another Postgres-backed engine.

## Decision

Option 1 for v1, sealed in `@kwivajs/workflows/src/engine/`. Re-evaluate only if an exit criterion is met: an unfixed correctness bug, an engine upgrade that cannot be mirrored for PGLite, or a required capability the engine cannot provide.

## Rationale

Replay, leases and signals are hard to get right; the project already has a maintained implementation and a working PGLite test.

## Trade-offs

- Version coupling and an opaque dependency.
- PGLite internals are mirrored.

## Consequences

- Contract tests pin the engine version.
- The adapter boundary keeps replacement feasible.

## Migration

Already in place; add the version registry and contract suite.
