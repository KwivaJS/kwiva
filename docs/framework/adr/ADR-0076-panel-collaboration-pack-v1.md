---
title: ADR-0076 — Collaboration pack ships in V1
status: Accepted
date: 2026-12-14
scope: @kwivajs/panel, @kwivajs/data, @kwivajs/storage
---

# ADR-0076 — Collaboration pack ships in V1

## Context

Comments, attachments, subscriptions, shares, imports and exports could be
deferred to keep V1 small, but they are the difference between a demo back office
and a usable one. The plan resolves that they ship in V1, while table
installation stays selectable so an app pays only for the packs it enables. This
also keeps V1 scope honest against the deferred list (workflows, XLSX/PDF,
extension contract).

## Decision

D1 — V1 includes comments, attachments, subscriptions, shares, imports and
exports as implemented features, not placeholders.

D2 — Internal tables are `panel_imports`, `panel_exports`, `panel_comments`,
`panel_attachments`, `panel_subscriptions` and `panel_shares`, alongside the core
tables in §7.2. `kwiva panel:install --features=core,imports,comments` creates
only the selected tables.

D3 — Installation is idempotent, and `kwiva panel:doctor` reports missing or
drifted tables. Migrations are authored in `@kwivajs/data`, never as raw SQL.

D4 — Attachments use storage signed URLs with short TTLs. Comments and rich text
render as escaped text or sanitized Markdown; no raw HTML field exists in V1.

D5 — Shares are signed, expiring, revocable and read-only by default, carrying a
share id, an ability ceiling and a token hash. The raw token is never stored, and
every open writes an audit event.

D6 — Imports and exports follow ADR-0075: queued, chunked, idempotent and
redacted, with dry run, progress and signed downloads.

D7 — User-scoped rows (preferences, saved views, dashboards, comments,
attachments, subscriptions, shares) are included in the app's data-export and
deletion paths.

D8 — Deferred: workflow/approval actions, XLSX/PDF import/export, notification
grouping and snooze, and the `PanelExtension` contract (V2).

## Consequences

Positive:

- V1 ships a complete record experience with no half-implemented tabs.
- Feature flags let small apps skip tables and jobs they do not need.

Trade-offs:

- More tables, jobs and security surface to install, migrate and prune.
- Feature flags multiply migration and test combinations; `panel:doctor` is the
  mitigation (V-27).
- Collaboration data increases the scope of user export and deletion.

## Alternatives considered

- **Defer the collaboration pack to V1.x.** Rejected: it would leave record pages
  and imports/exports visibly incomplete.
- **Always install every table.** Rejected: apps that do not use shares should
  not carry the table or its pruning job.
- **A separate `@kwivajs/panel-collaboration` package.** Rejected: it would split
  the manifest, abilities and audit sink for no boundary benefit.

## References

- [panel.md §7.2 Internal units and tables](../../features/panel.md#72-internal-units-and-tables),
  [§8.4 Shares and links](../../features/panel.md#84-shares-and-links),
  [§8.5 Data lifecycle and audit integrity](../../features/panel.md#85-data-lifecycle-and-audit-integrity),
  [§12 Record experience and imports/exports](../../features/panel.md#12-feature-inventory),
  [§15 ADR register](../../features/panel.md#15-adr-register)
- [ADR-0074](ADR-0074-panel-security-model.md),
  [ADR-0075](ADR-0075-typed-metrics-and-job-runners.md)
- Gates: `folder-convention.test.ts`, `size-budget.test.ts`
- Verification: V-09, V-10, V-27
