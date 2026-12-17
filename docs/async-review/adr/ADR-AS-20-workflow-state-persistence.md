# ADR-AS-20 — Workflow state persistence

- **Status**: Proposed
- **Scope**: `@kwivajs/workflows`, `@kwivajs/data`

## Context

OpenWorkflow owns its Postgres schema. Kwiva's PGLite backend reuses the Postgres backend through a SQL facade and mirrors migrations. The app database is PGLite/Postgres.

## Problem

Where does workflow state live, and how is the embedded backend kept working?

## Requirements

- One durable source of workflow state.
- Works with Postgres and PGLite.
- No duplicate run state in Kwiva tables.
- Upgrades fail loudly.

## Alternatives

1. Kwiva-owned workflow tables and engine.
2. Engine-owned tables (current).
3. A separate database just for workflows.

## Decision

Option 2. OpenWorkflow owns `workflow_runs`, `step_attempts`, schedules and
signals. Kwiva configures the backend and injects the PGLite instance; it does
not duplicate state. The PGLite SQL facade and migration mirror are version-pinned
and covered by a contract suite that runs the full lifecycle.

## Rationale

Duplicating engine state creates two sources of truth. The engine already supports Postgres.

## Trade-offs

- Coupling to engine schema and internals.
- PGLite mirror maintenance.

## Consequences

- Engine upgrades are a deliberate task with tests.
- Cross-tenant queries must join app-owned metadata carefully.

## Migration

Already in place; add version assertion and contract tests.
