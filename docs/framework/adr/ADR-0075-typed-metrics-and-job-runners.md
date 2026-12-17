---
title: ADR-0075 — Typed metrics and import/export jobs
status: Accepted
date: 2026-12-14
scope: @kwivajs/panel, @kwivajs/jobs, @kwivajs/data
---

# ADR-0075 — Typed metrics and import/export jobs

## Context

Dashboards need aggregations, and imports/exports can be large. Two shortcuts are
tempting and unsafe: a raw SQL or string-expression metric, and synchronous
import/export inside a request. Panel also owns internal persistence and pruning
jobs that must not leak into the app's auto-REST surface.

## Decision

D1 — The metric engine supports `count`, `sum`, `avg`, `min`, `max`, `ratio` and
`distinct` over declared columns, with date ranges, comparison periods, caching
and invalidation.

D2 — There is no raw SQL escape hatch and no string-expression metric. The metric
RPC rejects non-typed aggregation, and aggregates are served by `POST metrics`,
not by the list endpoint.

D3 — Imports and exports run as queued `@kwivajs/jobs` jobs (import, export, digest,
pruning): chunked transactions, idempotency keys, dry run and validation,
progress and per-row results, and an error-report CSV.

D4 — Exports enforce redaction and caps: guarded or configured fields never leave
the server, downloads are signed, and CSV cells that begin with `=`, `+`, `-` or
`@` are prefixed to prevent spreadsheet injection.

D5 — The action runner is sync or queued, with replay protection, undo where
safe, reauthorization at execution and redacted audit diffs.

D6 — Panel's internal units come from `panelInternalUnits(config)` and are merged
through the same `loadAppDefinition` path as app units. Internal models declare
explicit names, `routes: false`, no permission, no search and their own tables;
they are never exposed through auto-REST.

D7 — Persistence is created through `@kwivajs/data` migrations, never raw SQL.
Migration authorship stays in `@kwivajs/data`.

D8 — Retention pruning covers audit, notifications, exports, imports, revisions
and action requests. User export and deletion include Panel's user-scoped rows.

## Consequences

Positive:

- Analytics cannot become an injection surface, and aggregations stay
  introspectable.
- Large imports/exports are retryable, bounded in memory and observable.

Trade-offs:

- Typed aggregations are less expressive than SQL; a new aggregation is
  framework work, not an app-level query.
- Async UX needs polling, job infrastructure and idempotency keys supplied
  correctly.
- Internal models add tables and pruning jobs to every Panel install.

## Alternatives considered

- **A raw SQL metric field.** Rejected: injection surface and engine leakage.
- **Synchronous import/export.** Rejected: request timeouts, partial writes and
  no progress.
- **Client-side aggregation over full lists.** Rejected: unbounded payloads and
  no policy scoping.
- **Metric strings evaluated by a query engine.** Rejected: untyped and
  untestable.

## References

- [panel.md §7 Server surface](../../features/panel.md#7-server-surface),
  [§7.2 Internal units and tables](../../features/panel.md#72-internal-units-and-tables),
  [§8.5 Data lifecycle and audit integrity](../../features/panel.md#85-data-lifecycle-and-audit-integrity),
  [§9.5 Dashboards](../../features/panel.md#95-dashboards),
  [§12.6 Actions and workflows](../../features/panel.md#126-actions-and-workflows),
  [§12.7 Imports and exports](../../features/panel.md#127-imports-and-exports),
  [§12.8 Dashboards and analytics](../../features/panel.md#128-dashboards-and-analytics)
- [ADR-0010](ADR-0010-kysely-pglite-bunsql.md) (query builder),
  [ADR-0020](ADR-0020-search-postgres-fts.md) (Postgres FTS in `@kwivajs/data`),
  [ADR-0009](ADR-0009-definex-surface-covenant.md)
- Gates: `engine-imports.test.ts`, `size-budget.test.ts`
- Verification: V-09, V-10, V-11, V-12
