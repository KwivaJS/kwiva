# ADR-AS-01 — Event taxonomy

- **Status**: Proposed (async review, 2026-12-11)
- **Scope**: `@kwivajs/events`

## Context

Kwiva has one generic `defineEvent` mechanism. Domain events, integration
events, application notifications and realtime updates are indistinguishable,
yet they need different delivery guarantees.

## Problem

If everything is one mechanism, either every event pays for durability or
integration events silently lose their reliability. Separate parallel
abstractions would fragment the API.

## Requirements

- One declarative contract and one TypeScript inference model.
- Integration events can be durable; local events stay cheap.
- Realtime notifications are delivery, not business state.

## Alternatives

1. Four separate abstractions (domain/integration/application/realtime).
2. No taxonomy; let callers choose per emit.
3. One contract with explicit `kind` and `delivery` policy.

## Decision

Option 3. `defineEvent({ kind?, delivery: "local" | "durable" })`; `kind` is
`domain | integration | application` and defaults from `delivery`
(`integration` for durable, `domain` otherwise). Realtime stays a broadcast
option consumed by `@kwivajs/http`.

## Rationale

Delivery policy, not vocabulary, is what changes behavior. One contract keeps
inference and discovery intact.

## Trade-offs

- `kind` can be misused; it is descriptive, not enforcing.
- A durable event costs an outbox write.

## Consequences

- Local listeners keep in-process semantics.
- Durable events go through the outbox and inbox.
- Documentation must state the guarantee per delivery class.

## Migration

Additive: existing events default to `local`; no payload change.
