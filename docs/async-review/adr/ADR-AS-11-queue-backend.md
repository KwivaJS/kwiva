# ADR-AS-11 — Queue backend

- **Status**: Proposed
- **Scope**: `@kwivajs/jobs-pg-boss`

## Context

`pg-boss@12.41.0` is already wrapped and can run on Postgres or PGLite. The
default engine is memory. No broker exists in the dependency set.

## Problem

Which durable backend is the v1 target, and is a broker justified?

## Requirements

- Durable storage and leases.
- Works with Postgres and PGLite (the framework's database constraint).
- No new infrastructure category.
- Replaceable behind ADR-AS-10.

## Alternatives

1. Memory only.
2. pg-boss as the durable backend.
3. A Kwiva-owned Postgres queue schema.
4. Redis/BullMQ or an external broker.

## Decision

Option 2 for v1: pg-boss is the first durable backend, accessed through the
`QueueBackend` contract. The memory engine remains for dev/test and must be
rejected in production configuration. A Kwiva-owned Postgres backend may
replace pg-boss later if the adapter's semantics or maintenance cost become
prohibitive. No broker in v1.

## Rationale

It reuses existing infrastructure and is already integrated. A broker adds an
operational dependency before the outbox has been proven insufficient.

## Trade-offs

- pg-boss semantics are opaque and version-coupled.
- The mirror must disappear as a source of truth.

## Consequences

- Production configuration requires a durable backend.
- Adapter conformance tests are mandatory.

## Migration

Make memory non-default in production; keep it as the test default.
