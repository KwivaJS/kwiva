---
title: ADR-0123 — Nexora-derived token contract
status: Accepted
date: 2026-12-14
scope: @kwivajs/ui-kit, docs
---

# ADR-0123 — Nexora-derived token contract

## Context

The UI kit's acceptance target is strict reference parity with the Nexora
implementation: same layout, hierarchy, spacing, component anatomy and
interaction. Tailwind utility names and proportions only match if the token
contract matches, so the kit cannot invent its own palette or radius scale
and still claim parity. At the same time the tokens must stay semantic:
components never use raw palette utilities.

## Decision

D1 — Tokens are layered primitive → semantic → component. Components consume
semantic names (`bg`, `fg`, `card`, `muted`, `border`, `ring`, `primary`,
`success`, `warning`, `danger`, `info`, sidebar and chart groups, accents) and
never raw color utilities.

D2 — The palette is neutral oklch: a white canvas, near-black foreground,
neutral muted/border/ring steps, and a near-black primary. Status colors and
the six accent tints (blue, violet, emerald, amber, rose, cyan) are separate
signals for KPI tiles, notification kinds and stage dots.

D3 — Radius base is `0.625rem`. The Tailwind scale is an exact multiplier set:
`sm` × 0.6, `md` × 0.8, `lg` × 1, `xl` × 1.4, `2xl` × 1.8, `3xl` × 2.2,
`4xl` × 2.6.

D4 — Typography is Geist Variable for sans and headings, Geist Mono for mono,
loaded through `@fontsource-variable/geist`; spacing follows a 4px grid.

D5 — Tailwind v4 consumes the semantic tokens through `@theme inline`. Dark
mode overrides the same variables under `.dark`; it does not fork the utility
names.

D6 — Three density presets scale controls, rows, padding and font:
comfortable (32px control, 48px row, 16px card padding, 14px font), compact
(28/40/12/13), dense (24/32/8/12). Anatomy is preserved in all three.

D7 — Accent presets are `neutral`, `blue`, `violet`, `emerald`, `amber`,
`rose`. High-contrast mode raises border and text contrast without changing
layout. RTL uses logical properties (`ms-*`, `me-*`, `ps-*`, `pe-*`,
`text-start`).

D8 — Motion tokens are 150ms (hover/press), 200ms (popovers/sheets) and
250ms (page transitions) with the reference easing curve.

## Consequences

Positive: utility names and visual proportions match the reference; themes,
densities and accents are data, not forks; the token snapshot makes drift
visible.

Trade-offs: the contract is deliberately locked to the reference, so a
deviation needs a snapshot update and a parity review; native date inputs and
other browser-owned controls cannot be fully tokenized.

## Alternatives considered

- Invent a Kwiva palette. Rejected: breaks parity and the reference utility
  names.
- Ship raw Tailwind palette utilities. Rejected: no theming, no semantic
  meaning, dark mode becomes per-component.
- One density. Rejected: data-heavy back-office screens need dense rows.

## References

- [UI kit plan §2 Design DNA](../../features/ui-kit.md#2-design-dna)
- [UI kit plan §3 Token contract](../../features/ui-kit.md#3-token-contract)
- [ADR-0128](ADR-0128-component-gallery-conformance.md)
- Verification: U-06, U-07, U-14
