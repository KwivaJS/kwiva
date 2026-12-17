---
title: ADR-0079 — Deployment parity and lazy assets
status: Accepted
date: 2026-12-14
scope: @kwivajs/panel, @kwivajs/ui, @kwivajs/cli
---

# ADR-0079 — Deployment parity and lazy assets

## Context

The same Panel must run in local Bun, Neon Functions and Cloudflare Workers. If
codegen branches per provider, the three builds drift and bugs appear only in
production. Panel is also large: an eager bundle would tax every route, while the
reference budgets assume a lazy Panel chunk and a separate charts chunk.

## Decision

D1 — Identical generated source for all three targets. Codegen has no
provider-specific branch; provider injection is configuration at build time, not
different Panel source.

D2 — Panel is a lazy, code-split chunk. Pages are ordinary discovered page
modules, and the Panel chunk loads only when a panel route is hit. There is no
separate Panel client entry.

D3 — The build emits asset descriptors and `asset-manifest.gen.json` in the
`@kwivajs/ui` `AssetManifest` shape. Pages inject the entry and CSS from it, and
Panel CSS is its own budgeted surface.

D4 — No server specifier reaches the client (bundle-split gate), and the Panel
root imports no `@kwivajs/core` server barrel (browser-imports gate).

D5 — The §14.3 performance budgets apply: shell ≤120 KB gzip; first list route
≤220 KB; Panel CSS ≤30 KB; charts chunk ≤90 KB lazy; 1k-row table first paint
≤400 ms; 10k-row scroll ≥50 fps; palette open ≤80 ms; board drag commit ≤100 ms
optimistic; 8-widget dashboard ≤1.2 s warm; cached route transition ≤150 ms. A
regression beyond 10% fails `panel-budgets.test.ts`.

D6 — E2 smoke runs on all three targets, and codegen parity tests compare their
generated output.

D7 — Panel calls no provider management API; deployment adapters belong to the
host packages.

## Consequences

Positive:

- One source of truth across hosts, with predictable bundle budgets and
  cold-start behavior that can be measured.
- Lazy loading keeps non-Panel routes unaffected.

Trade-offs:

- Code-splitting and preload tuning add build complexity.
- Cold start and cache behavior vary by host, so the three-target smoke must be
  maintained.
- Budget gates need periodic recalibration as the Panel grows.

## Alternatives considered

- **Provider-specific Panel builds.** Rejected: silent drift and triple
  maintenance.
- **A single eager bundle.** Rejected: violates the shell and first-list budgets.
- **A separate Panel client SPA.** Rejected by ADR-0067: one route tree and one
  hydration path.
- **SSR-only Panel.** Rejected: the shell is interactive and the reference UX
  needs client state.

## References

- [panel.md §4 Routes](../../features/panel.md#4-routes),
  [§6 Manifest](../../features/panel.md#6-manifest),
  [§13 Waves E2](../../features/panel.md#13-waves),
  [§14.3 Performance budgets](../../features/panel.md#143-performance-budgets),
  [§14.5 Evidence artifacts](../../features/panel.md#145-evidence-artifacts)
- [ADR-0067](ADR-0067-one-package-one-route-tree.md),
  [ADR-0070](ADR-0070-panel-manifest-v1.md),
  [ADR-0024](ADR-0024-shared-boot-seam.md)
- Gates: `bundle-split.test.ts`, `panel-budgets.test.ts`,
  `engine-imports.test.ts`, `browser-imports.test.ts`, `size-budget.test.ts`
- Verification: V-01, V-17, V-18
