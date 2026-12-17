---
title: ADR-0077 — App-local ops screens
status: Accepted
date: 2026-12-14
scope: @kwivajs/panel, @kwivajs/jobs, @kwivajs/auth, @kwivajs/storage, @kwivajs/mcp, @kwivajs/events
---

# ADR-0077 — App-local ops screens

## Context

Panel's operations area could drift into a provider dashboard (Neon, Cloudflare,
domains, deployments, billing) or assume services that an app does not have. The
plan requires every ops screen to name its real source API, hide itself when the
capability is absent, and show a capability badge instead of failing.

## Decision

D1 — V1 ships queue, schedule, users, sessions, tenants, storage, search, MCP,
settings, events and health screens, plus the audit explorer and impersonation
where enabled.

D2 — Each screen names its real source API (§9.9). A missing API is planned
upstream work or the screen is hidden with a capability badge, and
`kwiva panel:doctor` reports the missing capability.

D3 — Ops screens are app-local: they inspect the app's own units and config and
never call Neon, Cloudflare or any provider management API.

D4 — Adapter contracts are internal `createX` builders (`createQueueAdapter`,
`createStorageAdapter`, …) selected by capability detection and config. They are
never `defineX` and never exported to app code.

D5 — Settings shows redacted app config sections, Panel preferences and
model-backed app settings only when the app declares them. Panel invents no app
settings model.

D6 — Events shows recent domain and job events from `@kwivajs/events`; health
composes runtime, dialect, migrations, routes, manifest, assets and adapters;
search uses `@kwivajs/data` helpers; MCP uses `@kwivajs/mcp` config and tools.

D7 — Queue and schedule use `@kwivajs/jobs` handles; users, sessions and tenants use
the Better Auth admin/organization bridge; impersonation stays opt-in and
audited.

D8 — A workflows view is optional and read-only.

## Consequences

Positive:

- The UI is honest: unavailable capabilities are hidden or badged, never broken.
- No provider coupling and no accidental second control plane.

Trade-offs:

- Many adapters to maintain, each with a contract test.
- Upstream API gaps delay screens (queue control, scheduler handles, auth
  helpers), so the capability matrix must be kept current.
- Capability detection can mask misconfiguration; `panel:doctor` and the badge
  text are the counterweight.

## Alternatives considered

- **Ship every screen regardless of capability.** Rejected: broken pages and
  false affordances.
- **Build a provider dashboard.** Rejected: that is `@kwivajs/cloud`'s hosted
  surface, not an app-local back office.
- **A separate ops application.** Rejected: it duplicates the shell, session and
  route tree (ADR-0067).

## References

- [panel.md §9.8 Operations](../../features/panel.md#98-operations),
  [§9.9 Ops capability matrix](../../features/panel.md#99-ops-capability-matrix),
  [§12.10 Operations](../../features/panel.md#1210-operations)
- [ADR-0078](ADR-0078-panel-provider-adapters-config-selected.md),
  [ADR-0074](ADR-0074-panel-security-model.md),
  [ADR-0076](ADR-0076-panel-collaboration-pack-v1.md)
- Gates: `graph.test.ts`, `engine-imports.test.ts`
- Verification: V-19, V-23, V-29
