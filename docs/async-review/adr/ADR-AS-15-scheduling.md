# ADR-AS-15 — Scheduling

- **Status**: Proposed
- **Scope**: `@kwivajs/jobs`

## Context

The scheduler ticks on an interval, evaluates minute-precision cron, and dispatches tasks. It has no last-run state or distributed lock. Multiple instances and sub-minute ticks can dispatch the same task repeatedly. Missed runs are not replayed.

## Problem

Recurring work must run exactly as often as configured across processes and restarts.

## Requirements

- One execution per due slot across instances.
- Survive restarts.
- Timezone-aware, including DST.
- Explicit missed-run policy.
- Distributed overlap exclusion.

## Alternatives

1. Keep the interval evaluator.
2. Persist `lastRunAt` and use an advisory lock.
3. Delegate to the durable backend's cron support.

## Decision

Option 2: `scheduler_runs(task, last_run_at)` plus a leader lock (Postgres
advisory lock or lease row). A tick dispatches only when the cron matches and
the slot has not run. Missed-run policy is `skip` (default) or `catch-up-one`.
Overlap exclusion uses the backend. Timezone evaluation stays with Croner.

## Rationale

Cron matching alone is not a scheduling guarantee; deduplication needs persisted state.

## Trade-offs

- One table and a lock.
- Catch-up can cause bursts.

## Consequences

- Scheduler is leader-only; workers remain horizontal.
- Tests cover two instances, DST and missed runs.

## Migration

Add the table; existing tasks run once per matching minute.
