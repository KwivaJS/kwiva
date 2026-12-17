# ADR-AS-02 — Event contract and versioning

- **Status**: Proposed
- **Scope**: `@kwivajs/events`

## Context

Events are TypeScript generics over a payload object, with no runtime identity
or version. A running consumer cannot detect that a producer changed the
contract.

## Problem

Adding a required field, renaming, or removing one breaks consumers silently at
runtime. Historical delivery cannot be replayed safely.

## Requirements

- Stable event identity across processes.
- Backward-compatible evolution within a version.
- Explicit breaking versions with consumer opt-in.
- Unknown versions never reach a handler.

## Alternatives

1. TypeScript-only compatibility.
2. Free-form JSON + consumer-side defensive coding.
3. Envelope with `name` + `version`, a registry keyed `name@version`, and
   upcasters.

## Decision

Option 3. Envelope fields per ADR-AS-03. Within a version: additive optional
fields only. A breaking change publishes a new version. Consumers register the
versions they accept. Upcasters convert old envelopes to the current shape at
the consumer boundary. Unknown versions go to the dead-letter path.

## Rationale

The registry makes compatibility an explicit, testable contract instead of a
compiler accident.

## Trade-offs

- More ceremony for small events.
- Upcasters must be maintained and tested.

## Consequences

- The event name is not the contract; `name@version` is.
- Replay of historical events requires retained upcasters.

## Migration

Existing payloads become version 1. Listeners get an adapter that unwraps the
envelope until they migrate.
