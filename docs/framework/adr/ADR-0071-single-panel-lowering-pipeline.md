---
title: ADR-0071 — One lowering pipeline
status: Accepted
date: 2026-12-14
scope: @kwivajs/panel
---

# ADR-0071 — One lowering pipeline

## Context

Generated and curated resources could be implemented twice: generated screens
from the model IR and curated screens from descriptors. Two implementations would
mean two field maps, two relation adapters, two security paths and two audit
sinks, and they would drift. The plan treats this as a hard rule and as risk R3.

## Decision

D1 — All three modes lower through one shared pipeline: the same descriptor
builders, field-kind map, relation adapters, view engines, security middleware,
audit sink, query contract and ui-kit components.

D2 — Generated mode is not a separate CRUD implementation, and curated mode is
not a fork. `hybrid` merges generated and curated descriptors and then lowers
once.

D3 — Lowering produces screen, route and query plans that generated pages
consume. The CLI modules `panel-lowering.ts`, `panel-pages.ts`,
`panel-route-map.ts`, `panel-views.ts` and `panel-dashboard.ts` are the only
codegen path.

D4 — Overrides are inputs to the same pipeline, not bypasses: resource screen
overrides, ops-page overrides (`definePanelPage({ override })`) and descriptor
replacement by const reference still pass through lowering, security and audit.

D5 — Parity is a hard gate. V-02 lowers an identical model through generated and
curated modes and compares the resulting screens, security checks and audit
events.

D6 — A capability added to one mode must be expressed in the shared descriptor
vocabulary or rejected for both modes.

## Consequences

Positive:

- One bug surface and one security review for every mode.
- Overrides cannot quietly escape authorization or audit.
- Generated output stays a pure function of the manifest.

Trade-offs:

- The shared vocabulary must be a superset of both modes, so a generated-only
  shortcut can be constrained by a curated abstraction.
- The pipeline is a change bottleneck: every mode pays for its complexity.
- Parity tests need representative models to be meaningful.

## Alternatives considered

- **Two pipelines (generated and curated).** Rejected: duplicated security and
  audit paths and guaranteed drift.
- **Generated CRUD as generic REST screens plus a separate curated React app.**
  Rejected: two apps, two shells, two authorization models.
- **Per-mode codegen templates.** Rejected: templates diverge faster than a
  shared lowering stage.

## References

- [panel.md §11 Generated / curated parity](../../features/panel.md#11-generated--curated-parity),
  [§5 Construct system](../../features/panel.md#5-construct-system--18-factories),
  [§6 Manifest](../../features/panel.md#6-manifest),
  [§13 Waves](../../features/panel.md#13-waves)
- [ADR-0068](ADR-0068-panel-mode-and-conflict-policy.md),
  [ADR-0069](ADR-0069-eighteen-panel-factories.md),
  [ADR-0070](ADR-0070-panel-manifest-v1.md)
- Gates: `size-budget.test.ts`, `folder-convention.test.ts`
- Verification: V-02, V-04, V-05, V-24
