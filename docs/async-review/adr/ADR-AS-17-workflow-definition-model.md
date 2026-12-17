# ADR-AS-17 — Workflow definition model

- **Status**: Proposed
- **Scope**: `@kwivajs/workflows`

## Context

`defineWorkflow(options, handler)` wraps OpenWorkflow's spec and fn. `name` is the durable identity, `version` is an optional string, and the step API passes through unchanged.

## Problem

There is no version selection policy, no event trigger, no concurrency key and no compensation model. The definition surface is thin.

## Requirements

- Stable durable identity and explicit versioning.
- Strong input typing and runtime validation.
- Ordinary TypeScript control flow.
- Event-triggered starts.
- No workflow DSL.

## Alternatives

1. Keep the thin wrapper.
2. Add a Kwiva DSL for steps and branches.
3. Extend the declarative options while keeping the handler procedural.

## Decision

Option 3: `defineWorkflow({ name, version, schema, retryPolicy,
concurrency, schedules, triggerOn }, handler)`. The `step` API remains the
engine's. A version registry maps `[name, version]` to the implementation.

## Rationale

A DSL would duplicate TypeScript and break replay transparency. The missing pieces are metadata and lifecycle policy, not syntax.

## Trade-offs

- Version management becomes a framework responsibility.
- Trigger wiring needs the event bus at boot.

## Consequences

- Runs are version-pinned.
- Event triggers carry the envelope id as an idempotency key.

## Migration

Existing workflows default to version `"1"` and no triggers.
