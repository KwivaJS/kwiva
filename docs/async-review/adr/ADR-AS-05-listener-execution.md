# ADR-AS-05 — Listener execution

- **Status**: Proposed
- **Scope**: `@kwivajs/events`

## Context

Listeners are discovered units mounted at boot with an `AppContext`. They
support priority, once, patterns and an optional queue. Failures in `emit`
are partially isolated; queued listeners have no durable driver wired.

## Problem

Listener execution lacks explicit ordering, timeout and durable queuing
guarantees, and a failing listener can be silently ignored.

## Requirements

- Predictable registration and ordering.
- Isolation between listeners.
- Timeout/abort support.
- Durable option without importing `@kwivajs/jobs`.
- No import-time attachment.

## Alternatives

1. Per-event ad-hoc subscriptions only.
2. A framework-internal bus with discovered mountable listeners (current).
3. A full consumer-group model.

## Decision

Keep option 2 and extend it:

- Discovered listeners mount once at boot with `AppContext`.
- Priority then registration order; `once` supported.
- Parallel by default, sequential per event declaration; all failures
  reported.
- Per-listener timeout via the enclosing job/workflow context when queued.
- `queue` metadata routes through an injected driver; the driver receives the
  full envelope. Without a driver, queued fallback is explicitly best-effort.
- `idempotency: "event"` uses the inbox.

## Rationale

The current shape is sound for in-process delivery and composes with the outbox
without a package cycle.

## Trade-offs

- Global injection seams remain (driver, bus) and need careful boot ordering.

## Consequences

- Listeners stay declarative and testable.
- Durable listener execution depends on the job backend.

## Migration

Wire the driver at boot; keep the in-process fallback for dev.
