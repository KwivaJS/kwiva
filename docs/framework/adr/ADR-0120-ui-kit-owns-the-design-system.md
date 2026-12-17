---
title: ADR-0120 — ui-kit owns the design system
status: Accepted
date: 2026-12-14
scope: @kwivajs/ui-kit, docs
---

# ADR-0120 — ui-kit owns the design system

## Context

Kwiva's visual layer is consumed by `@kwivajs/panel`, `@kwivajs/cms`,
`@kwivajs/auth` screens and app pages, while `@kwivajs/ui` renders pages and
layouts. If each consumer owned its own tokens, primitives or icon set, the
product would drift: the same button would look different per package, a
theme change would need several edits, and each package would pull its own UI
engines into the bundle. The reference product keeps one design language in a
single UI package, and the plan adopts that shape for Kwiva.

## Decision

D1 — `@kwivajs/ui-kit` is the single owner of the visual layer: the token
contract, theme provider, density, accents, high contrast and RTL scaffolding,
shadcn-derived component source, the Phosphor icon registry, form fields,
data-display and shell components, the five view engines, charts and stat
cards, the CSS build descriptor and the component gallery.

D2 — Every UI engine is sealed inside `@kwivajs/ui-kit` in the adapter file or
folder named for it (`src/primitives/base-ui/`, `src/table/table-adapter.ts`,
`src/charts/chart-adapter.ts`, ...). No consuming package imports an engine
directly.

D3 — `@kwivajs/ui-kit` is a leaf in the `@kwivajs/*` graph: it has no `@kwivajs/*`
dependency. React and React DOM are peer dependencies.

D4 — Consumers are `@kwivajs/panel`, `@kwivajs/cms`, `@kwivajs/auth` and app code.
`@kwivajs/ui` is the renderer (pages, layouts, route wiring) and stays
presentation-free; it does not depend on ui-kit (ADR-0129).

D5 — UI components are plain React exports, not `defineX` constructs. The
factory covenant (ADR-0009) applies to app-facing framework constructs, not
to presentational components.

## Consequences

Positive:

- One token source and one component anatomy for every Kwiva surface.
- Theme, density, accent, high-contrast and RTL changes happen once.
- One seal per engine makes the engine-imports gate meaningful.
- Apps and Panel consume the same package without a framework cycle.

Trade-offs:

- ui-kit becomes a large package; size budgets, folder conventions and the
  gallery are load-bearing.
- A breaking component change propagates to every consumer.
- ui-kit cannot use helpers from other `@kwivajs/*` packages, so small
  utilities (`cn`, formatters, a11y helpers) live locally.

## Alternatives considered

- Keep tokens and components in `@kwivajs/ui`, the renderer. Rejected: it
  couples presentation to routing and leaves ui-kit without a purpose.
- One design system per app. Rejected: guarantees drift and duplicates
  engines.
- Depend on an external design-system package at runtime. Rejected: no
  ownership of anatomy, tokens or accessibility fixes.

## References

- [UI kit plan §0 Product boundary](../../features/ui-kit.md#0-product-boundary)
- [UI kit plan §1 Package structure](../../features/ui-kit.md#1-package-structure)
- [ADR-0009](ADR-0009-definex-surface-covenant.md),
  [ADR-0121](ADR-0121-shadcn-source-over-runtime-dependency.md),
  [ADR-0129](ADR-0129-no-ui-to-ui-kit-edge.md)
- Verification: U-01, U-02, U-19
