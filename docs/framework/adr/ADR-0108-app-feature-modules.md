---
title: ADR-0108 — App feature modules
status: Accepted
date: 2026-12-09
scope: @kwivajs/core, @kwivajs/http, @kwivajs/testing, @kwivajs/cli
---

# ADR-0108 — App feature modules

## Context

`defineApp` discovers one flat application tree (`src/app/models`,
`src/app/http/controllers`, `src/ui/pages`, …). That is right for small apps,
but larger apps need a composition unit that answers three questions without
ad-hoc wiring:

1. Which units belong to one feature?
2. What URL namespace does the feature own?
3. How do two features avoid identity and route collisions?

`docs/plans/modules.md` proposed app feature modules and explicitly rejected a
new package: composition and discovery already live in `@kwivajs/core`
(ADR-0009, ADR-0013, ADR-0014), and every package above the kernel already
depends on core.

## Decision

### D1 — Modules are a core concept, not a package

`defineModule` lives in `@kwivajs/core` (app/modules domain). No `@kwivajs/modules`
or `@kwivajs/modular` package is created. No engine, runtime, or dependency edge
is added; `@kwivajs/core` keeps zero `@kwivajs/*` dependencies.

A module is an app-local composition unit inside one Kwiva application. It is
not a package, not a `defineApp` replacement, and not a runtime plugin system.

### D2 — Folder is scope, const is identity

Modules are discovered from `src/modules/<scope>/module.ts`. The folder name is
the scope; exactly one exported const ending in `Module` and tagged
`kind: "module"` is the identity. No `name` argument is accepted, matching the
convention-first rule (ADR-0009).

A folder without `module.ts` is ignored. Zero or multiple module exports, a
non-module `*Module` export, a duplicate identity, or `enabled: false` (skipped)
are handled explicitly.

### D3 — Module folders mirror the global tree

For each `UnitKind`, the module folder is derived from `DEFAULT_FOLDERS` by
stripping `src/app/` or `src/` (for example `http/controllers`, `ui/pages`,
`workflows`). New unit kinds are mirrored automatically. Pages recurse; every
other kind stays flat. `http/contracts/` is never discovered. Module MCP tools
and database artifacts are handled by the CLI folder loaders.

### D4 — Identity is projected per consumer, not renamed globally

Scope is applied only where the consumer supports namespacing:

- Controllers: route-id name `<scope>.<ConstName>`; `fullPath` prefixed.
- Services: registry key `<scope>.<ConstName>` (`loadService` still resolves by
  factory identity).
- Listeners: scoped display name.
- Policies/gates, models, events: raw names, because their consumers key by
  them. Duplicate model names, policy resources, gate names, or event names
  across scopes are errors.
- Pages: module prefix applied to the explicit `path` or derived `route`.
- Tasks, commands, workflows, MCP tools, migrations, seeders: validated by the
  CLI loaders with scoped diagnostics/ledger names.

Duplicate final HTTP routes (`method + fullPath`) are rejected by
`@kwivajs/http`’s manifest after prefixes and auto-REST routes are assembled.

### D5 — Additive, not a replacement

Global discovery keeps working. Assembly order is global discovered → module
discovered → additive arrays. `assembleApp` keeps its public shape and becomes
module-aware. `AppDefinition.modules` registers additive modules outside the
app tree; v1 additive modules contribute context bags and scope identity, while
their units still use the additive unit arrays.

### D6 — Kernel and boot

`createKernel` assembles modules, exposes them as `Kernel.modules`, loads
optional module config under `config.modules.<scope>`, and merges module
`state`/`decorate`/`resolve` after global app values. `loadAppDefinition` reads
`bootstrap/app.ts` (or the examples’ `src/bootstrap/app.ts`); the testing boot
seam exposes it as `appUnits.modules`.

### D7 — Deferred

Nest-style `imports`/`exports`, module DI containers, module-level auth
providers or database drivers, table-name prefixing, module-local layouts, and
provider implementation work are deferred. Each needs its own ADR if pursued.

## Consequences

- One composition path; no second package to version or depend on.
- `@kwivajs/core` grows additively (`defineModule`, `assembleModules`,
  `discoverModules`, `discoverModuleUnits`, `discoverAppKind`, `moduleFolderFor`,
  `moduleRelativeFolder`, `loadAppDefinition`, `joinRoutePath`, module types).
- `@kwivajs/http` gains `assertUniqueRoutePaths` and consumes core’s
  `joinRoutePath`.
- `@kwivajs/testing` boot and `@kwivajs/cli` generators/loaders become
  module-aware.
- Model const names remain globally unique; table prefixing stays out of scope.
