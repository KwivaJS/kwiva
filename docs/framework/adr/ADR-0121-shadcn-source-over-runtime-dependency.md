---
title: ADR-0121 — shadcn source over runtime dependency
status: Accepted
date: 2026-12-14
scope: @kwivajs/ui-kit, docs
---

# ADR-0121 — shadcn source over runtime dependency

## Context

shadcn is a distribution model for component source, not a component library
imported at runtime. Kwiva needs to restyle every component to its tokens,
split Base UI primitives across files that stay under the 400-line budget, and
let an app copy a component out for local modification without importing a
bare engine. Installing shadcn as a runtime dependency would freeze anatomy
and make local extension impossible.

`@base-ui/react` is chosen as the only primitive engine. Its surface is too
large for one file, so the engine seal is a folder, not a file.

## Decision

D1 — shadcn is a **code source**, not a runtime dependency. Component source
is generated into `src/primitives/shadcn/`, one component per file, kept
readable, and restyled to Kwiva tokens.

D2 — `@base-ui/react` is the only primitive engine. Every import of it lives
under `src/primitives/base-ui/`, one file per primitive family plus
`index.ts`. The folder is the seal; no other file imports Base UI.

D3 — `cmdk` is sealed in `src/primitives/command-adapter.ts` and exists only
beneath the shadcn `Command` component.

D4 — `kwiva ui:add <component>` copies component source into
`src/ui/components/` in the app, rewrites every engine import to
`@kwivajs/ui-kit/*`, preserves `data-slot` attributes (ADR-0130), and records
the copy in a manifest so `kwiva ui:diff` can show drift.

D5 — No engine is bare re-exported. Every public export has an explicit
Kwiva-owned type.

## Consequences

Positive: we own anatomy, styling, accessibility fixes and the upgrade path;
copy-in extension works without leaking engines into app code; the engine
seal is mechanically checkable, including `.tsx` files.

Trade-offs: upstream drift is real (pin the source revision, record it in the
gallery, use `kwiva ui:diff`); generated source is more code to review than a
dependency; the chosen primitive engine's registry maturity must be covered
by the gallery.

## Alternatives considered

- Depend on shadcn at runtime. Rejected: no local restyle, no copy-in.
- Adopt more than one primitive engine. Rejected: two seals, inconsistent
  behavior and no single adapter contract.
- Hand-write every primitive over Base UI. Rejected: slower and less complete
  than generated source.

## References

- [UI kit plan §1 Package structure](../../features/ui-kit.md#1-package-structure)
- [UI kit plan §4.1 shadcn-derived primitives](../../features/ui-kit.md#41-shadcn-derived-primitives)
- [ADR-0009](ADR-0009-definex-surface-covenant.md),
  [ADR-0130](ADR-0130-token-overrides-via-data-slot.md)
- Verification: U-01, U-05, U-13
