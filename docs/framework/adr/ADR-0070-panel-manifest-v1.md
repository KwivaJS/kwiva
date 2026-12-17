---
title: ADR-0070 — `PanelManifest` v1
status: Accepted
date: 2026-12-14
scope: @kwivajs/panel, @kwivajs/cli
---

# ADR-0070 — `PanelManifest` v1

## Context

The manifest is the frozen contract between Panel descriptors, CLI codegen, the
server and the client. It crosses package and process boundaries, is hashed for
determinism, and must never carry runtime state. Past framework contracts drifted
because fields were renamed or populated with closures and timestamps.

## Decision

D1 — `export const PANEL_MANIFEST_VERSION = 1 as const`. The `PanelManifest`
shape is `schemaVersion`, `mode`, `features`, the descriptor arrays for models,
panels, resources, relation managers, pages, widgets, actions, fields, filters,
lenses, metrics, notifications, tools, views, charts, stats, imports, exports,
commands, dashboards and navigation.

D2 — Additive-only. New optional fields or descriptor arrays are allowed;
existing fields are never removed, renamed or retyped. Unknown fields are
ignored by older builds; an unknown `schemaVersion` fails with an actionable
error naming the manifest file and the expected version.

D3 — Deterministic. Descriptors are immutable and sorted by stable key; the
manifest contains no timestamps, absolute paths, random ids or provider calls. A
double build on two machines hashes identically (V-03).

D4 — Data-only. No closures, DB handles, credentials, secrets, provider clients,
model instances, absolute paths or timestamps.

D5 — `route` lives on each `PanelDescriptor`, not at the manifest root; multiple
panels share one manifest.

D6 — Assets are not in the manifest. The build emits `asset-manifest.gen.json`
in the `@kwivajs/ui` `AssetManifest` shape, and pages inject the entry and CSS from
it.

D7 — Module-scoped descriptors carry `key: "<scope>.<ConstName>"` and
`module: "<scope>"`.

D8 — Merge order is generated → curated → overrides; duplicate keys warn and
apply the conflict policy (ADR-0068).

D9 — `navigation` and `dashboards` are derived deterministically from
descriptors and config and included in the manifest, so the client never
re-derives a different tree.

D10 — Generated artifacts are `src/.kwiva/types/panel.manifest.gen.ts` and
`src/.kwiva/types/panel.server.gen.ts`. Generated pages are real page modules
under `src/.kwiva/pages/panel/**`; `panel:build` is idempotent and writes only
changed files.

## Consequences

Positive:

- Consumers pin to a version and ignore unknown additions, so Panel packages
  evolve without lockstep releases.
- Determinism gives reproducible builds and cheap drift detection.

Trade-offs:

- Every descriptor addition is a schema decision and needs validation and
  documentation.
- Large apps get large manifests; descriptor pruning by permission and feature
  flags is required (risk R6).
- Excluding timestamps means build metadata must live outside the manifest.

## Alternatives considered

- **An unversioned manifest.** Rejected: older builds would silently misread
  newer data.
- **A runtime JSON store instead of generated modules.** Rejected: it loses type
  checking and determinism.
- **Including assets in the manifest.** Rejected: assets are a build output
  already modeled by `@kwivajs/ui`.
- **Including closures for custom components.** Rejected: the manifest crosses
  the server/client boundary and must stay data-only.

## References

- [panel.md §6 Manifest](../../features/panel.md#6-manifest),
  [§2 Package structure](../../features/panel.md#2-package-structure)
- [ADR-0009](ADR-0009-definex-surface-covenant.md) (frozen contracts),
  [ADR-0013](ADR-0013-convention-based-assembly.md),
  [ADR-0014](ADR-0014-file-based-routes.md),
  [ADR-0068](ADR-0068-panel-mode-and-conflict-policy.md)
- Gates: `barrel-surface.test.ts`, `size-budget.test.ts`, `bundle-split.test.ts`
- Verification: V-03, V-18, V-24, V-26
