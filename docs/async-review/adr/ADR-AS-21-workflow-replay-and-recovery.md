# ADR-AS-21 — Workflow replay and recovery

- **Status**: Proposed
- **Scope**: `@kwivajs/workflows`

## Context

Workers lease runs; expired leases are reclaimable; replay restores from step history. A lease can expire while the old worker is still executing, and a run may resume after a deployment changed the code.

## Problem

What is guaranteed after a crash, restart or deploy?

## Requirements

- No completed step re-executed.
- In-flight work eventually settled.
- No replay against a different implementation than the one that started.
- Duplicate execution acknowledged where unavoidable.

## Alternatives

1. No leases; a run is lost with the worker.
2. Leases plus replay (current engine).
3. Leases plus replay plus version pinning and fencing.

## Decision

Option 3: keep engine leases and replay; add a Kwiva version registry so a run executes the `[name, version]` it started with; document that lease overlap can duplicate an in-flight step and that steps must be idempotent; provide `rerunWorkflowRun` as an explicit admin operation.

## Rationale

Version pinning closes the deploy hazard; fencing is an engine concern and is not reimplemented.

## Trade-offs

- Old versions must stay registered until runs drain.
- Duplicate in-flight steps remain possible.

## Consequences

- A retirement check before removing a version.
- Recovery tests after restart and after a version bump.

## Migration

Register existing definitions as version `"1"`.
