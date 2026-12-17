# ADR-AS-04 — Event dispatch semantics

- **Status**: Proposed
- **Scope**: `@kwivajs/events`

## Context

`emit` currently runs listeners concurrently through `Promise.all`, surfaces
only the first failure, and may defer delivery to `afterResponse` depending on
an event flag or a bus driver. The mode is implicit.

## Problem

Developers cannot tell from a call site whether delivery is awaited, deferred
or durable, and concurrent listeners make side-effect order unpredictable.

## Requirements

- Explicit, documented semantics per method.
- Ordering available when needed.
- No silently dropped listener failures.
- A clear boundary between local and durable publication.

## Alternatives

1. Keep one `emit` with config-dependent behavior.
2. Make everything sequential.
3. Distinct methods with declared semantics.

## Decision

Option 3:

- `emit(event, payload)`: awaited in-process delivery; parallel by default,
  sequential when the event declares `dispatch: "sequential"`.
- `emitUntil`: sequential first-response.
- `emitAsync`: after-response / microtask, best effort, documented.
- `publish`: durable outbox, at-least-once.

Listener failures are aggregated (`AggregateError`) rather than first-only.

## Rationale

The method name should state the guarantee. Ordering becomes a property of the
contract, not a hope.

## Trade-offs

- More API surface.
- Sequential mode can be slower and couples listeners through failure.

## Consequences

- `queued: true` becomes `emitAsync` or a queued listener, not a hidden flag.
- The bus driver no longer changes call-site meaning.

## Migration

`queued: true` maps to `emitAsync`; the bus driver is deprecated.
