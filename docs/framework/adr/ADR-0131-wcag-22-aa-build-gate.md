---
title: ADR-0131 — WCAG 2.2 AA is a build gate
status: Accepted
date: 2026-12-14
scope: @kwivajs/ui-kit, docs
---

# ADR-0131 — WCAG 2.2 AA is a build gate

## Context

Accessibility treated as a late audit is a recorded risk (U-R7): by the time
a component ships, its keyboard model, focus management and labeling are hard
to retrofit. The plan requires every component to support keyboard
navigation, focus visibility, all states and WCAG 2.2 AA, and the gallery
already renders every state and theme.

## Decision

D1 — From wave A2 onward, axe and keyboard checks run in CI as build gates,
not release-time audits.

D2 — The gate requires zero serious or critical axe findings across the
gallery.

D3 — Full keyboard reachability; focus visible with a 3px ring; focus returns
after dialogs and sheets.

D4 — Semantics are required: `aria-sort`, `aria-selected`, `aria-busy`,
`aria-live` for async work, labelled dialogs and described invalid fields.

D5 — Reduced motion, forced colors and high contrast are verified in the
gallery. RTL is mirrored with logical properties and tested with a locale
fixture.

D6 — Charts expose `ChartDataTable` and a text summary; color is never the
only signal.

D7 — Minimum target is 24×24 CSS px (32px preferred); contrast is 4.5:1 for
text and 3:1 for UI.

D8 — A failing gate blocks merge; deviations require an explicit register
entry.

## Consequences

Positive: accessibility is designed in, not patched; the gallery gives one
reproducible report; component authors get fast feedback.

Trade-offs: more work per component; axe catches only part of the problem, so
keyboard and manual checks stay mandatory; gates can be noisy and need
triage.

## Alternatives considered

- Audit before release. Rejected: too late and expensive.
- Automated axe only. Rejected: misses keyboard and focus-order failures.
- Waiver by default. Rejected: the gate would stop meaning anything.

## References

- [UI kit plan §6 Accessibility](../../features/ui-kit.md#6-accessibility)
- [UI kit plan §8 Verification](../../features/ui-kit.md#8-verification)
- [ADR-0128](ADR-0128-component-gallery-conformance.md)
- Verification: U-09, U-10, U-11
