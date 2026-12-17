# ADR-AS-25 — Application lifecycle integration

- **Status**: Proposed
- **Scope**: `@kwivajs/core`, `@kwivajs/cli`, `@kwivajs/events`, `@kwivajs/jobs`, `@kwivajs/workflows`

## Context

Boot installs the event bus and validates config; `serve/dev` starts a jobs worker and scheduler; `queue:work` and `workflows:work` are separate commands. Shutdown stops workers in a CLI-specific order. Globals hold bus, engine, cipher, outbox and workflow runtime.

## Problem

Startup and shutdown behavior is fragmented, and background context is not captured at HTTP/ORM boundaries.

## Requirements

- No import-time side effects.
- Explicit role-based startup (`web`, `worker`, both).
- Ordered graceful shutdown with a deadline.
- Metadata captured at the boundary.
- Multiple instances safe.

## Alternatives

1. Keep CLI-specific wiring.
2. A lifecycle registry in core that packages register with.
3. One runtime object per app.

## Decision

Option 2, minimally: each subsystem exposes `startX`/`stopX`; the CLI composes them in a documented order; no package auto-starts. Importing a package opens nothing. HTTP captures metadata into the execution scope. Shutdown: stop intake → abort/drain with deadline → stop workflow worker → stop backend → dispose bus.

## Rationale

Explicit composition keeps packages pure and testable, while a documented order prevents draining after the database closes.

## Trade-offs

- More CLI wiring code.
- Global seams still exist for backward compatibility.

## Consequences

- Tests assert that import starts nothing and shutdown is idempotent.
- Multi-process deployments share only durable state, not globals.

## Migration

Move existing `startAppRuntime` wiring behind the documented order; keep command names.
