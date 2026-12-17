---
title: ADR-0069 — 18 `definePanel*` factories
status: Accepted
date: 2026-12-14
scope: @kwivajs/panel, @kwivajs/core, @kwivajs/cli
---

# ADR-0069 — 18 `definePanel*` factories

## Context

Every app-facing Kwiva construct is a `defineX` factory with a `make:` generator
(ADR-0009, ADR-0139). Panel needs a bounded vocabulary covering panels,
resources, relations, pages, widgets, actions, fields, filters, lenses, metrics,
notifications, tools, views, charts, stats, imports, exports and commands.
Dashboards, screens and saved views could each become another factory; an
unbounded set would make discovery, the manifest and generators impossible to
review.

## Decision

D1 — Exactly eighteen factories ship: `definePanel`, `definePanelResource`,
`definePanelRelationManager`, `definePanelPage`, `definePanelWidget`,
`definePanelAction`, `definePanelField`, `definePanelFilter`, `definePanelLens`,
`definePanelMetric`, `definePanelNotification`, `definePanelTool`,
`definePanelView`, `definePanelChart`, `definePanelStat`, `definePanelImport`,
`definePanelExport`, `definePanelCommand`.

D2 — Every factory returns a frozen, data-only descriptor tagged with its kind
(`panel`, `panel.resource`, `panel.relation-manager`, …). The const name is the
identity; no factory accepts a string name argument. Module units project as
`<scope>.<ConstName>` (ADR-0108).

D3 — Each factory has a default folder and a `kwiva make:panel-*` generator whose
template calls the factory, so `defineX` + `make:` parity is complete. All
eighteen are added to `scripts/definex-allowlist.ts`.

D4 — `definePanelScreen` is deliberately dropped. Screen overrides live on the
resource (`screens: { list, detail }`); generated ops screens are overridden with
`definePanelPage({ override: "ops.queue", component })`.

D5 — Dashboards are composed, not a nineteenth factory: `definePanelWidget`
declares dashboard membership and span, `definePanelChart`/`definePanelStat` are
widget payloads, `src/config/panel.ts` sets the default dashboard, and saved
dashboards are rows.

D6 — `definePanelView` supports exactly five kinds: `table`, `board`,
`timeline`, `gallery`, `split`. Date and date-range fields use styled native
inputs from ui-kit.

D7 — Cross-descriptor references are const references
(`actions: [PublishPostAction]`), not lowercase strings. Strings remain only for
model field names, relation names and ops-screen override ids.

D8 — One descriptor per file. A file exporting two tagged descriptors is a
validation error; helpers belong in subfolders.

## Consequences

Positive:

- One uniform, discoverable API with generator parity and manifest coverage.
- The vocabulary is closed, so codegen and tests can enumerate it exhaustively.

Trade-offs:

- Eighteen factories are a real learning cost (risk R2); generators, the gallery
  and an example app are the mitigation.
- Every factory needs typed options, validation, lowering, abilities and tests,
  so the surface is expensive to extend.
- Adding a nineteenth factory requires amending this ADR.

## Alternatives considered

- **One generic `definePanelComponent(kind, options)`.** Rejected: it loses typed
  options and per-kind validation.
- **Nineteen factories including `definePanelScreen`.** Rejected: screens are
  resource and ops-page overrides, not a separate unit.
- **Class-based resource definitions.** Rejected: they are not data-only and
  cannot be serialized into the manifest.
- **Runtime descriptors stored in the database.** Rejected: V1 does not execute
  arbitrary stored UI configuration.

## References

- [panel.md §5 Construct system](../../features/panel.md#5-construct-system--18-factories),
  [§5.1 Factory example](../../features/panel.md#51-factory-example),
  [§2.1 One panel discovery kind](../../features/panel.md#21-one-panel-discovery-kind)
- [ADR-0009](ADR-0009-definex-surface-covenant.md),
  [ADR-0139](ADR-0139-public-api-standard.md),
  [ADR-0108](ADR-0108-app-feature-modules.md)
- Gates: `definex-surface.test.ts`, `barrel-surface.test.ts`,
  `folder-convention.test.ts`, `size-budget.test.ts`
- Verification: V-04, V-05, V-20, V-26
