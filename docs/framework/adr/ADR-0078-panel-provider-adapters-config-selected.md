---
title: ADR-0078 — Provider adapters are config-selected
status: Accepted
date: 2026-12-14
scope: @kwivajs/panel, @kwivajs/core, @kwivajs/cli
---

# ADR-0078 — Provider adapters are config-selected

## Context

Panel needs storage, search, cache, queue/schedule, MCP, auth and database-backed
persistence. Naming a provider driver inside Panel's config would duplicate the
framework's config sections, risk credentials in a UI-facing file, and make
Panel depend on provider packages. At the same time, Panel's internal adapters
must exist as code; the question is what they are allowed to be.

## Decision

D1 — Panel never names a provider driver. It reads capability from the owning
section: storage from `src/config/storage.ts`, search from `search.ts`, cache
from `cache.ts`, queue and schedule from `jobs.ts`, MCP from `mcp.ts`, auth,
sessions and impersonation from `auth.ts`, and database-backed preferences and
audit from `database.ts`.

D2 — Panel's internal builders (`createQueueAdapter`, `createStorageAdapter`, …)
are `createX` installers, never `defineX`. They are chosen by capability
detection plus config, and they are never exported to app code.

D3 — `PanelConfig` holds no credentials, tokens or SDK clients. It configures
Panel behavior (route, mode, branding, navigation, features, limits), not
drivers.

D4 — No provider adapter is a public Panel construct. Provider packages
(`@kwivajs/neon`, `@kwivajs/cloudflare`, `@kwivajs/cloud`) are not Panel dependencies,
and no provider SDK is imported.

D5 — Engine builders stay internal to the package that owns the engine. Panel
imports capabilities through `@kwivajs/*` packages, never engines directly.

D6 — The `@kwivajs/*` graph stays acyclic, and `@kwivajs/core` never depends on
`@kwivajs/panel`.

## Consequences

Positive:

- One configuration style across the framework; drivers and secrets live in one
  place per capability.
- Panel composes whatever the app already has and can be installed without a
  provider decision.

Trade-offs:

- Debugging spans several config files, so `panel:doctor` must report which
  capability came from which section.
- Capability detection adds branching that contract tests must cover.
- Apps cannot override an adapter from Panel config; they change the owning
  section instead.

## Alternatives considered

- **Panel config with `driver: "neon"` fields.** Rejected: duplicated config and
  credentials near the UI.
- **Exporting `definePanelStorageAdapter`.** Rejected: adapters are
  configuration, not app-facing constructs (ADR-0009).
- **Panel-owned provider clients.** Rejected: it would make Panel a provider
  integration and violate the no-provider-access rule.

## References

- [panel.md §3.2 Driver selection lives elsewhere](../../features/panel.md#32-driver-selection-lives-elsewhere),
  [§2 Package structure](../../features/panel.md#2-package-structure)
- [ADR-0009](ADR-0009-definex-surface-covenant.md),
  [ADR-0013](ADR-0013-convention-based-assembly.md),
  [ADR-0138](ADR-0138-dependency-injection-model.md)
- Gates: `graph.test.ts`, `engine-imports.test.ts`, `definex-surface.test.ts`
- Verification: V-17, V-19
