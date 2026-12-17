---
title: ADR-0067 — One package, one route tree
status: Accepted
date: 2026-12-14
scope: @kwivajs/panel, @kwivajs/core, @kwivajs/ui, @kwivajs/cli
---

# ADR-0067 — One package, one route tree

## Context

A back office can easily become a second application: its own client entry,
hydration root, asset pipeline and manifest. Panel is meant to be an opt-in route
tree inside a Kwiva app, and apps may mount more than one panel (`/panel`,
`/admin`, `/ops`). The kernel also has to discover Panel units without learning
Panel's internal taxonomy.

## Decision

D1 — One manifest, one shell, one route tree. Every Panel route hangs off a panel
base path, and all panels in an app share the manifest, navigation tree and
lowering pipeline.

D2 — Each `definePanel` declares its base path; `config.panel.route` is only the
default (`/panel`). `defaultPanel` is the const name mounted at `route` and is
validated against the manifest. Multiple panels are allowed, but duplicate base
paths fail.

D3 — Panel routes are emitted as real page files under `src/.kwiva/pages/panel/**`.
They are ordinary discovered pages, so route-tree entries, typed links, layouts,
hydration and the asset manifest come from the existing `@kwivajs/ui` pipeline.
There is no separate Panel client entry, hydration root or asset system.

D4 — `{base}/{resource}` uses the model's REST segment as its default slug
(pluralized snake case) so Panel and `/api` agree; a resource may declare `slug`
to escape a reserved word or a collision. Reserved slugs (`pages`, `tools`,
`settings`, `notifications`, `audit`, `search`, `imports`, `exports`, `_rpc`) are
validated at build time.

D5 — `@kwivajs/core` gains one `panel` discovery kind, not eighteen. It is
recursive like `pages`, accepts only objects tagged with a Panel descriptor kind
through a generic `accept` predicate, and maps to one additive
`AppDefinition.panel?: PanelUnit[]` array. Core never names a Panel type.

D6 — Modules mirror the kind automatically (ADR-0108). `definePanel` may appear
once globally or once per module with a unique base path. The eighteen folders
remain Panel's own taxonomy and are mirrored inside each module.

D7 — One descriptor per file; the const name is the identity. Generated pages
are gitignored and watch-ignored, and `panel:build` is idempotent, so codegen
cannot trigger a rebuild loop.

## Consequences

Positive:

- One route tree, one shell and one hydration path; Panel cannot drift into a
  second application.
- Adding a Panel unit kind is a one-line kernel change with module mirroring for
  free.

Trade-offs:

- Base-path collisions and reserved slugs are build errors that apps must
  resolve.
- The accept predicate is a discovery option, so malformed tagged exports fail
  at validation rather than being silently skipped.
- Generated pages are not reviewable in git; the manifest and generators are the
  source of truth.

## Alternatives considered

- **A separate Panel SPA with its own client entry and hydration root.**
  Rejected: it duplicates the `@kwivajs/ui` pipeline and splits layouts and typed
  links.
- **Eighteen `UnitKind` entries and eighteen `AppDefinition` arrays.**
  Rejected: it makes the kernel name a package's taxonomy and expands every
  module registry for no runtime benefit.
- **A manifest per panel.** Rejected: navigation, overrides and conflict policy
  need one merged view.

## References

- [panel.md §2 Package structure](../../features/panel.md#2-package-structure),
  [§2.1 One panel discovery kind](../../features/panel.md#21-one-panel-discovery-kind),
  [§4 Routes](../../features/panel.md#4-routes)
- [ADR-0013](ADR-0013-convention-based-assembly.md) (config and folders),
  [ADR-0014](ADR-0014-file-based-routes.md) (pages),
  [ADR-0108](ADR-0108-app-feature-modules.md) (module mirroring)
- Gates: `graph.test.ts`, `barrel-surface.test.ts`, `folder-convention.test.ts`,
  `bundle-split.test.ts`, `size-budget.test.ts`
- Verification: V-01, V-18, V-24, V-26
