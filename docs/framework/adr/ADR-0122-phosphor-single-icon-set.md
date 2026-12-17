---
title: ADR-0122 — Phosphor as the single icon set
status: Accepted
date: 2026-12-14
scope: @kwivajs/ui-kit, docs
---

# ADR-0122 — Phosphor as the single icon set

## Context

Icons appear in every surface: navigation, toolbars, tables, empty states,
notifications and auth pages. Mixing icon sources produces inconsistent
stroke weights, grids and optical sizes, and app code that imports an icon
package directly breaks the "app code imports only `@kwivajs/*`" rule. Bundle
size is the second risk: importing a whole icon barrel ships thousands of
unused icons.

## Decision

D1 — `@phosphor-icons/react` is the only icon set. No other icon package and
no ad-hoc inline SVG icon library.

D2 — The engine is sealed in `src/icons/phosphor-adapter.ts`, the only file
that imports it.

D3 — `icon-names.gen.ts` is generated from a pinned Phosphor export list and
gives a closed, typed union of names. It is committed and changes only with an
intentional dependency bump.

D4 — The adapter imports a curated set through per-icon subpaths, never the
whole barrel, and maps names to components.

D5 — `icon-map.ts` records the reference icon name → Phosphor equivalent so
every icon used by the reference surfaces has a named replacement.

D6 — App-specific names are registered with `registerIcons({ ... })` in
`src/config/ui.ts`; app code references names, never engine imports.

D7 — Weight, size and color come from props or tokens; no hardcoded hex
values. Icon-only controls require an accessible label.

## Consequences

Positive: one visual family, typed names, a tree-shaken bundle, and app code
that stays engine-free.

Trade-offs: every new icon needs a registry entry; a Phosphor bump can rename
exports and regenerate the union; per-icon imports are verbose inside the
adapter.

## Alternatives considered

- Inline SVG icons per component. Rejected: no shared weight/size system and
  easy to drift.
- A mixed icon vocabulary from several sources. Rejected: inconsistent grids
  and duplicate bytes.
- Import the full Phosphor barrel. Rejected: defeats the bundle budget.

## References

- [UI kit plan §4.2 Phosphor icon registry](../../features/ui-kit.md#42-phosphor-icon-registry)
- [ADR-0120](ADR-0120-ui-kit-owns-the-design-system.md)
- Verification: U-04
