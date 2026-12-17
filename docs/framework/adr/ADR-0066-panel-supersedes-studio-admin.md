---
title: ADR-0066 — Panel supersedes Studio/Admin
status: Accepted
date: 2026-12-14
scope: @kwivajs/panel, docs
---

# ADR-0066 — Panel supersedes Studio/Admin

## Context

Two earlier plans split the back office: the Studio plan owned generated screens,
and the Admin plan owned composition and navigation. Both reserved ADR blocks and
both described packages that do not exist in source. `docs/features/panel.md` now
defines one back-office product, so keeping two packages (or two sets of reserved
decisions) would duplicate taxonomy, manifests and security seams.

ADR-0025 already merged the Studio (ADR-0066–ADR-0073) and Admin
(ADR-0074–ADR-0079) blocks into a single Panel block. This ADR records the
package-level consequence of that supersession.

## Decision

D1 — `@kwivajs/panel` is the single back-office package. It absorbs the
generated-screen responsibilities of the Studio plan and the composition and
navigation responsibilities of the Admin plan.

D2 — No compatibility shims. No `@kwivajs/studio` or `@kwivajs/admin` package, alias,
re-export or deprecated subpath is created, and no source directory is kept for
either name.

D3 — `docs/features/studio.md` and `docs/features/admin.md` remain as historical
rationale with superseded banners pointing at `docs/features/panel.md`; they are
not implementation contracts.

D4 — Panel is an opt-in route tree inside a Kwiva app, not a separately deployed
admin application and not a hosted control plane. It reads the app's models,
policies, jobs, storage, search indexes, MCP tools and settings, and it uses the
app's session and authorization.

D5 — `@kwivajs/cms` builds on Panel (`cms → panel`); Panel never depends on CMS or
on a provider package.

D6 — ADR numbers ADR-0066–ADR-0079 are owned by this Panel block, and ADR-0025
remains the allocation authority.

## Consequences

Positive:

- One package, one construct taxonomy, one manifest and one security model instead
  of two overlapping back offices.
- Users and maintainers get one install path and one documentation entry point.

Trade-offs:

- `@kwivajs/panel` is a large package with a wide surface; the lazy subpath split in
  ADR-0079 keeps the client cost bounded.
- Documentation keeps two superseded plans for provenance, which can confuse
  readers unless the banners are maintained.
- Anyone who built against the old plan labels must re-read the Panel plan; there
  is no migration shim by design.

## Alternatives considered

- **Keep Studio and Admin as two packages.** Rejected: duplicated CRUD, shell,
  manifest and authorization seams, and two competing back offices.
- **Ship a thin `@kwivajs/admin` shim that re-exports Panel.** Rejected: a shim is a
  permanent compatibility tax for a package that never shipped.
- **Keep Admin as a composition layer over Panel.** Rejected: composition is
  already a Panel concern (`definePanel`, shell, navigation), so the layer would
  add a package without adding a decision.

## References

- [panel.md §0 Product boundary](../../features/panel.md#0-product-boundary),
  [§0.3 Relationship to the superseded plans](../../features/panel.md#03-relationship-to-the-superseded-plans),
  [§15 ADR register](../../features/panel.md#15-adr-register)
- [ADR-0025](ADR-0025-adr-numbering-registry.md) (slot allocation and block merge),
  [ADR-0009](ADR-0009-definex-surface-covenant.md) (package graph),
  [ADR-0013](ADR-0013-convention-based-assembly.md)
- Gates: `graph.test.ts`, `barrel-surface.test.ts`, `engine-imports.test.ts`
- Verification: V-01, V-02, V-03, V-17, V-23
