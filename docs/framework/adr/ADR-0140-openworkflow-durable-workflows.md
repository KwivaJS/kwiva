---
title: ADR-0140 — Durable workflows: OpenWorkflow engine in @kwivajs/workflows
status: Accepted
date: 2026-12-07
scope: @kwivajs/workflows
---

# ADR-0140 — Durable workflows: OpenWorkflow engine in @kwivajs/workflows

## Context

`@kwivajs/jobs` covers queued work: dispatch, retries, chains, batches, cron, and
worker dispatch. It does not cover durable execution — memoized steps, replay
after a crash or deploy, durable timers, signals, deadlines, and versioned
in-flight runs. Applications need both, and the framework's catalog has no
durable-workflow construct.

OpenWorkflow (`openworkflow@0.12.0`) is a TypeScript durable-execution engine
with exactly the missing semantics: a worker-driven state machine persisted in
a backend, step memoization through replay, `step.run` / `step.sleep` /
`step.runWorkflow` / `step.sendSignal` / `step.waitForSignal`, retry policies,
deadlines, cancellation, schedules, and Postgres/SQLite backends. Its API is
small and its engine boundaries are explicit.

## Decision

### D1 — One wrapper package, sealed engine

`openworkflow`, `openworkflow/*`, and its optional `postgres` driver are
imported **only** inside `@kwivajs/workflows` (specifically `src/engine/`).
`test/functionality/engine-imports.test.ts` owns the engine entry. App code
imports only `@kwivajs/workflows` / `@kwivajs/*`. No engine type or error reaches
application code unless re-exported as a structural type from the wrapper.

### D2 — Postgres is the only durable backend

The `workflows` config section accepts exactly one backend: `postgres` with a
connection URL, optional `namespaceId`, `schema`, and `runMigrations`. There is
**no SQLite backend option** and no SQLite file in the framework. Kwiva's
database layer is Postgres/PGLite; workflows follow that constraint by keeping
run state in Postgres. An in-memory `Backend` implementation is used only by the
test harness (`withWorkflows`) — it is not a config-selectable backend.

### D3 — `defineWorkflow` is the app-facing factory

`defineWorkflow(options, handler)` returns a `WorkflowDefinition` with a
stable `spec`, the handler `fn`, and `start()` / `schedule()` helpers. The const
name is the Kwiva identity (ADR-0009); `options.name` is the **durable identity**
used by the backend and must not change while runs are in flight. OpenWorkflow's
`step` API is passed through unchanged — replay correctness depends on it.
`kwiva make:workflow` generates into `src/app/workflows/` with a `Workflow`
suffix; that folder is discovered by `defineApp` and additive
`app.workflows` registrations remain supported.

### D4 — Runtime initialization is explicit

`initWorkflows(section)` creates the backend and client and installs a
process-wide runtime (`getWorkflowsRuntime` / `getWorkflowsClient`). Nothing
opens a database as a side effect of importing a module. `kwiva workflows:work`
loads app config, registers discovered workflows, starts a worker, and stops
worker then backend on SIGINT/SIGTERM. Config validation is wired into the
shared `applyConfigSections` seam used by CLI and tests.

### D5 — Replay determinism is the app's responsibility

Workflow handlers replay from the beginning for every run. Side effects and
non-deterministic reads (`Date.now`, random values, network/database calls)
must live inside `step.run`. Input schemas use the shared Standard Schema
contract; step outputs must be JSON-serializable. Version changes that move or
rename steps need an explicit `version` and a conditional code path.

### D6 — Complements jobs; no event bridge in v1

A workflow orchestrates; a job performs a unit of queued work. Workflows may
call `dispatch()` from `@kwivajs/jobs` inside a step. Signal send/wait is exposed
through the raw OpenWorkflow API; a bridge from `@kwivajs/events` is deferred
until its delivery semantics are specified.

## Rationale

- Re-implementing replay, leases, heartbeats, and crash recovery would be a
  new engine inside the framework and would duplicate a maintained project.
- The wrapper keeps the engine replaceable and keeps app imports stable.
- Postgres-only state avoids a second storage system and matches the
  framework's existing database constraint.
- Explicit initialization keeps module imports pure and test setup honest.

## Consequences

- New dependency: `openworkflow@0.12.0` (plus optional `postgres` driver) in
  `@kwivajs/workflows`; the engine seal and defineX allowlist learn it.
- `@kwivajs/workflows` depends only on `@kwivajs/core`, so the package graph stays
  acyclic; the CLI and testing packages depend on it.
- Workflow tables (`workflow_runs`, `step_attempts`, `workflow_signals`,
  schedules) are owned and migrated by OpenWorkflow, not by `@kwivajs/data`
  migrations.
- Tests use an in-memory backend fake; integration tests against a real
  Postgres instance remain a deployment concern.
