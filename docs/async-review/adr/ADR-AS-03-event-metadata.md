# ADR-AS-03 — Event metadata

- **Status**: Proposed
- **Scope**: `@kwivajs/events`, `@kwivajs/core`

## Context

Events currently carry only a payload. Nothing identifies an emission, its
origin, its tenant, its actor or its place in a causal chain.

## Problem

Without metadata there is no dedupe, no audit, no tracing and no safe
background context propagation.

## Requirements

- Identity and time.
- Tenant and actor captured at publication, never re-derived later.
- Correlation, causation and trace.
- Minimal, serializable, versioned.
- Trust boundaries explicit.

## Alternatives

1. Put metadata inside the payload.
2. A parallel side-channel (ALS) available to listeners.
3. A separate envelope wrapping the payload.

## Decision

Option 3: `{ id, name, version, kind, occurredAt, publishedAt?, source,
tenantId?, actor?, correlationId?, causationId?, traceId?, attempt, payload }`.
Tenant and actor are captured synchronously from the current context at
publication. Consumers treat them as untrusted data and re-authorize.

## Rationale

Metadata must travel with the event across serialization, delay and replay.
ALS does not survive those boundaries. Keeping it out of the payload preserves
the domain type.

## Trade-offs

- Every listener signature changes (mitigated by an adapter).
- Stale or forged metadata is possible if a consumer trusts it.

## Consequences

- Event IDs enable inbox dedupe.
- Trace fields enable end-to-end tracing.

## Migration

Version 1 envelope with an adapter for payload-first handlers.
