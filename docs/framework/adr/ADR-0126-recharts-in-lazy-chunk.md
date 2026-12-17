---
title: ADR-0126 — Recharts in a lazy chunk
status: Accepted
date: 2026-12-14
scope: @kwivajs/ui-kit, docs
---

# ADR-0126 — Recharts in a lazy chunk

## Context

Charts are used on dashboards and detail pages, not on every route, and the
chart engine is one of the heaviest dependencies in the UI layer. If Recharts
were imported from the ui-kit root, every Panel page would pay for it. The
plan also requires accessible charts: a text summary and a table fallback,
not color alone.

## Decision

D1 — Recharts is sealed in `src/charts/chart-adapter.ts`; no other file
imports it.

D2 — `ChartContainer` is the only public entry to the chart engine. Every
chart type (area, line, bar, stacked bar, horizontal bar, pie, donut, radar,
radial, funnel, scatter, treemap, heatmap, gauge, bullet) renders through it.

D3 — The engine is loaded in a lazy chunk. `@kwivajs/ui-kit` root and
`@kwivajs/panel` root do not pull Recharts; chart consumers import
`@kwivajs/ui-kit/charts`.

D4 — Every chart has a text summary and an accessible `ChartDataTable`
fallback. Color is never the only signal.

D5 — `ChartTooltip`, `ChartLegend`, `ChartEmpty`, `ChartSkeleton` and
`ChartExport` are part of the chart surface.

## Consequences

Positive: the Panel root chunk stays small; dashboards show skeleton and
empty states while the chunk loads; accessibility is built into the only
entry.

Trade-offs: a loading boundary on every chart surface; more snapshot
targets; the chart chunk budget is a real constraint (U-R5).

## Alternatives considered

- Import Recharts from the root. Rejected: penalizes every page.
- Hand-roll SVG charts. Rejected: 15 chart types is too much custom code.
- No charts. Rejected: dashboards are a core reference surface.

## References

- [UI kit plan §1.1 Public subpaths](../../features/ui-kit.md#11-public-subpaths)
- [UI kit plan §4.8 Charts](../../features/ui-kit.md#48-charts)
- [ADR-0120](ADR-0120-ui-kit-owns-the-design-system.md)
- Verification: U-11, U-15
