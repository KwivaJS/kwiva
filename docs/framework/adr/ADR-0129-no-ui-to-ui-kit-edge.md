---
title: ADR-0129 — No ui → ui-kit edge
status: Accepted
date: 2026-12-14
scope: @kwivajs/ui-kit, @kwivajs/ui, docs
---

# ADR-0129 — No `ui → ui-kit` edge

## Context

`@kwivajs/ui` is the renderer: pages, layouts, route wiring and rendering.
`@kwivajs/ui-kit` is the visual layer: tokens, components, patterns and
engines. It is tempting to let the renderer import a button or a token, but
that would make routing depend on presentation and blur which package owns
the design language. Panel and apps already depend on ui-kit directly.

## Decision

D1 — `@kwivajs/ui` does not depend on `@kwivajs/ui-kit`, and `@kwivajs/ui-kit`
does not depend on `@kwivajs/ui` (or any other `@kwivajs/*` package).

D2 — `@kwivajs/panel`, `@kwivajs/cms`, `@kwivajs/auth` and app code depend on
ui-kit.

D3 — The renderer stays presentation-free: it owns no visual components,
tokens or UI engines.

D4 — ui-kit owns the presentational shell and pattern components
(`AppShell`, `Sidebar`, `Topbar`, `PageHeader`, auth layouts) that routes
render.

D5 — The graph gate (`graph.test.ts`) and the `package.json` assertion
(U-19) enforce the boundary.

## Consequences

Positive: the renderer stays small and replaceable; the graph stays acyclic;
presentation has one owner; an app can use ui without ui-kit and vice versa.

Trade-offs: an app that wants both installs both; developers must know which
package a component belongs to; shared helpers cannot live in ui-kit if ui
needs them.

## Alternatives considered

- Merge ui and ui-kit. Rejected: presentation and rendering have different
  release cadence and different consumers.
- Let ui depend on ui-kit. Rejected: puts visual engines and tokens in the
  renderer.
- Put shared helpers in ui-kit. Rejected: ui-kit is a leaf with no
  `@kwivajs/*` dependency.

## References

- [UI kit plan §0 Product boundary](../../features/ui-kit.md#0-product-boundary)
- [UI kit plan §1.1 Public subpaths](../../features/ui-kit.md#11-public-subpaths)
- [ADR-0120](ADR-0120-ui-kit-owns-the-design-system.md)
- Verification: U-19
