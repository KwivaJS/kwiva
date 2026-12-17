# ADR-AS-23 — Package boundaries

- **Status**: Proposed
- **Scope**: `@kwivajs/events`, `@kwivajs/jobs`, `@kwivajs/workflows`, `@kwivajs/core`

## Context

Three packages model different things: in-process events, queued work and durable workflows. They already share seams (listener queue driver, job outbox, workflow steps dispatching jobs) without sharing an engine.

## Problem

Should events, jobs and workflows share one execution foundation?

## Requirements

- No dependency cycle.
- Each package's guarantee remains explicit.
- Shared metadata and primitives without a shared engine.
- Engines sealed in their owning package.

## Alternatives

1. One unified async execution package.
2. Three independent packages with duplicated primitives.
3. Three packages plus a small shared semantics module in core.

## Decision

Option 3. `@kwivajs/core` owns `ExecutionMetadata`, transaction scope, error
taxonomy, backoff and idempotency-key derivation. `@kwivajs/events` owns event
contracts and outbox/inbox contracts. `@kwivajs/jobs` owns queue, worker and
scheduler. `@kwivajs/workflows` owns the engine adapter. Bridges are injected,
never imported across packages.

## Rationale

The three have genuinely different durability models; unifying them would blur
guarantees. Duplicating metadata and retry math would drift.

## Trade-offs

- Injected seams are harder to trace than direct imports.
- Core grows.

## Consequences

- The acyclic graph gate stays green.
- Each package's tests can run in isolation.

## Migration

Move shared helpers into core incrementally; no package edge added.
