---
title: ADR-0125 — Five view engines
status: Accepted
date: 2026-12-14
scope: @kwivajs/ui-kit, docs
---

# ADR-0125 — Five view engines

## Context

Back-office data needs more than a table: pipeline stages, chronological
histories, media grids and master-detail layouts. The reference exposes
several data views including a calendar. If each view grew its own toolbar,
filter state and sort state, users would see inconsistent controls and the
team would maintain five copies of the same context.

## Decision

D1 — Exactly five view engines: **table**, **board**, **timeline**,
**gallery** and **split**. Table uses TanStack Table and TanStack Virtual;
board drag-and-drop uses dnd-kit with keyboard move alternatives; timeline,
gallery and split are descriptor-driven.

D2 — All five share the same filter/sort context, so switching views keeps
the user's query.

D3 — Each engine imports its third-party dependency only through its sealed
adapter (`table-adapter.ts`, `virtual-adapter.ts`, `dnd-adapter.ts`).

D4 — Calendar is not a view (ADR-0124).

D5 — Views are presentational: they accept descriptors, data and callbacks;
they never fetch or call a route.

## Consequences

Positive: consistent toolbar and filters across presentations; one place per
interaction model; the table's 10k-row budget is handled by virtualization.

Trade-offs: five engines to test and maintain; each view needs its own
keyboard and accessibility contract; descriptor shapes must stay shared or
the common context breaks.

## Alternatives considered

- Table only. Rejected: board and split are first-class reference surfaces.
- Calendar as a sixth view. Rejected by ADR-0124.
- Independent ad-hoc views per page. Rejected: duplicated state and controls.

## References

- [UI kit plan §4.5 Views](../../features/ui-kit.md#45-views)
- [UI kit plan §5 Page patterns to codify](../../features/ui-kit.md#5-page-patterns-to-codify)
- [ADR-0124](ADR-0124-no-calendar-surface.md)
- Verification: U-03, U-12
