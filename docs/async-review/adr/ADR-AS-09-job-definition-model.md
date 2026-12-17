# ADR-AS-09 — Job definition model

- **Status**: Proposed
- **Scope**: `@kwivajs/jobs`

## Context

`defineJob` is a well-typed factory whose identity is the const object. Durable
backends need a stable string identity to decode persisted envelopes.

## Problem

Object identity cannot cross a process boundary; the pg-boss adapter requires a
manually maintained `jobs` key registry.

## Requirements

- Stable identity for durable storage.
- Strong input inference and runtime validation.
- Declarative retries, timeout, concurrency and idempotency.
- Reusable across workers.

## Alternatives

1. Object identity only (current).
2. String name required.
3. Object identity at the type level plus a required stable `name` for durability.

## Decision

Option 3: `defineJob({ name, version?, input, queue, retries, timeoutMs,
concurrency, idempotencyKey, priority, unique, middleware, handler })`. The
const remains the developer-facing identity; `name@version` is the durable
identity recorded in queue envelopes. Duplicate `name@version` registration
throws at boot.

## Rationale

Both identities are needed: ergonomics in code, stability on the wire.

## Trade-offs

- One naming convention to enforce.
- Renaming is a breaking change for in-flight jobs.

## Consequences

- The pg-boss registry becomes a discovered registry.
- Versioned handlers can evolve payloads.

## Migration

Jobs without `name` get one derived from the const at discovery; the registry
is generated at boot.
