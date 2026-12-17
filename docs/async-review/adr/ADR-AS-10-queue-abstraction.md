# ADR-AS-10 — Queue abstraction

- **Status**: Proposed
- **Scope**: `@kwivajs/jobs`

## Context

`QueueEngine` is synchronous and memory-shaped. `DurableQueueEngine` bolts async
lifecycle and leases on top by relying on TypeScript's void-return
assignability. The pg-boss mirror hides enqueue failures.

## Problem

A synchronous interface cannot honestly represent I/O, leases or failures.

## Requirements

- Async operations with surfaced errors.
- Capability differences visible.
- Reservation semantics, not just reads.
- Memory backend remains trivial for tests.

## Alternatives

1. Keep the sync core and duck-type durability.
2. One async interface for every backend.
3. An async-first contract with an explicit capability descriptor.

## Decision

Option 3: `QueueBackend` with `capabilities()`, `enqueue`, `reserve`, `extend`,
`complete`, `retry`, `fail`, `release`, `get`, `stats`, `start`, `stop`,
`health`. Records carry lifecycle state. The memory implementation satisfies it
with resolved promises; tests stay synchronous-friendly.

## Rationale

Leases and I/O are fundamental; capabilities prevent pretending all backends
are equal.

## Trade-offs

- A broad interface; small backends implement no-ops.
- Breaking change for every caller of the old engine.

## Consequences

- The worker can be backend-agnostic and multi-process safe.
- Adapters declare what they actually support.

## Migration

Provide a compatibility shim over the old `QueueEngine` for one release; move
worker and dispatch to the new contract.
