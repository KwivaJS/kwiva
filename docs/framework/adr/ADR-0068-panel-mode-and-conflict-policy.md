---
title: ADR-0068 — Mode and conflict policy
status: Accepted
date: 2026-12-14
scope: @kwivajs/panel
---

# ADR-0068 — Mode and conflict policy

## Context

Panel can derive screens from the model IR, render only declared descriptors, or
do both. Once both exist, a curated resource and a generated resource can claim
the same model and route. The app needs an explicit, build-time-visible answer
instead of an implicit precedence buried in codegen.

## Decision

D1 — Three modes: `generated` (CRUD and ops screens from the frozen model IR and
discovered units), `curated` (only declared `definePanel*` constructs), and
`hybrid` (generated screens plus curated additions and overrides).

D2 — `hybrid` is the default.

D3 — The default conflict policy is `curated-wins-redirect-generated`: when a
curated resource claims a generated model, the generated route redirects to the
curated one.

D4 — The alternatives are `suppress-generated` (hide the generated route) and
`coexist` (keep both, distinguished by slug and navigation entry).

D5 — Conflicts are detected at build time and printed by `kwiva panel:doctor`.
Merge order is generated descriptors → curated descriptors → overrides;
duplicate keys log a warning and then apply the conflict policy.

D6 — `src/config/panel.ts` is a plain `defineConfig` section (`PanelConfig`),
never a factory (ADR-0013). `enabled: false` is a true no-op: no routes, pages,
assets, manifest entries, RPC endpoints or client chunk.

D7 — `route`, `defaultPanel`, `mode` and `conflictPolicy` are validated at
boot/build against the manifest, and invalid values fail with an actionable
error.

## Consequences

Positive:

- Apps choose their level of customization without forking Panel.
- Conflicts are explicit and reported before deploy rather than resolved
  silently at runtime.
- One lowering pipeline still serves all modes (ADR-0071).

Trade-offs:

- Redirecting generated routes can surprise users who bookmarked them; the
  curated page must preserve the useful screen.
- `coexist` can produce duplicate navigation entries and confusing slugs.
- Three modes multiply test combinations, mitigated by the V-02 parity gate.

## Alternatives considered

- **Generated-only.** Rejected: it cannot express custom screens, fields,
  relations or actions.
- **Curated-only.** Rejected: it throws away the value of the model IR for
  ordinary CRUD.
- **Last descriptor wins with no policy.** Rejected: silent precedence is
  unpredictable and untestable.
- **A `definePanelScreen` escape hatch.** Rejected in ADR-0069; overrides live on
  resources and pages.

## References

- [panel.md §0.2 Modes](../../features/panel.md#02-modes),
  [§3 Configuration](../../features/panel.md#3-configuration),
  [§6 Manifest](../../features/panel.md#6-manifest)
- [ADR-0013](ADR-0013-convention-based-assembly.md) (config sections),
  [ADR-0071](ADR-0071-single-panel-lowering-pipeline.md) (one pipeline),
  [ADR-0069](ADR-0069-eighteen-panel-factories.md) (overrides)
- Gates: `graph.test.ts`, `barrel-surface.test.ts`
- Verification: V-01, V-02, V-27
