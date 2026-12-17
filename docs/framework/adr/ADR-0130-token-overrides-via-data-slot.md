---
title: ADR-0130 — Token overrides via data-slot
status: Accepted
date: 2026-12-14
scope: @kwivajs/ui-kit, docs
---

# ADR-0130 — Token overrides via `data-slot`

## Context

`kwiva ui:add` copies component source into an app for local modification.
Copied code drifts from the package, and apps that override internal class
names break when the source is regenerated. The kit needs stable override
points that survive copying and upgrades, plus a way to see drift.

## Decision

D1 — Every component exposes stable `data-slot` attributes on its structural
parts.

D2 — `kwiva ui:add` preserves `data-slot` attributes when copying source and
records the component in a manifest.

D3 — Token overrides target `data-slot` hooks (and semantic tokens), not
internal class names or DOM structure.

D4 — `kwiva ui:diff` shows drift between a copied component and the current
package source.

D5 — Copied components keep importing `@kwivajs/ui-kit/*`; they never
introduce a bare engine import into app code.

D6 — `data-slot` names are a public contract: renaming one is a breaking
change.

## Consequences

Positive: overrides survive regeneration; upgrades are reviewable; apps stay
engine-free.

Trade-offs: slots must be designed and documented; every structural change
needs a compatibility decision; the manifest adds state to the app.

## Alternatives considered

- Override Tailwind classes in app CSS. Rejected: brittle and invisible to
  upgrades.
- Fork the component entirely. Rejected: no diff and no shared fixes.
- A CSS-in-JS theming API. Rejected: new runtime and a different styling
  model.

## References

- [UI kit plan §4.1 shadcn-derived primitives](../../features/ui-kit.md#41-shadcn-derived-primitives)
- [ADR-0121](ADR-0121-shadcn-source-over-runtime-dependency.md)
- Verification: U-13
