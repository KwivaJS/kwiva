# Kwiva Admin (Panel Builder) Implementation Plan

> **SUPERSEDED — 2026-11-28.** `@kwivajs/admin` is merged into `@kwivajs/panel`.
> This document is kept only as historical rationale for Nova/Filament-style
> resources, actions, lenses, metrics and widgets. The canonical plans are
> `docs/features/panel.md` and `docs/features/ui-kit.md`. Its ADR block was
> merged into ADR-0066–ADR-0079 by amendment to
> `docs/framework/adr/ADR-0025-adr-numbering-registry.md`.

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build Kwiva Admin as a separately installed, opinionated panel builder for Kwiva apps. It combines Nova-style resources, actions, filters, lenses, metrics, custom tools, authorization, and inline relationships with Filament-style panels, schemas, forms, infolists, tables, actions, widgets, notifications, and plugin composition, while compiling everything through Kwiva’s in-built, opt-in Studio surface and its frozen model IR.

**Architecture:** Add `@kwivajs/admin` as a separate package with browser, manifest, server, and build subpaths. Admin descriptors are declared with `defineX` factories under default folders, compiled by the CLI into a deterministic `AdminManifest`, and lowered into in-built Studio screen descriptors plus concrete generated `/admin/**` pages. Admin never reimplements CRUD; it owns the back-office composition layer. Studio remains the in-built, opt-in generated UI surface, not a separate app or hosted control plane.

**Tech Stack:** Bun 1.4.0, strict TypeScript, `@kwivajs/studio` as the in-built generated-screen engine, `@kwivajs/ui-kit` as the sole owner of Base UI and Tailwind, `@kwivajs/core` model IR, `@kwivajs/auth` policies and gates, `@kwivajs/client` hooks, `@kwivajs/http` controllers, `@kwivajs/jobs` queued actions, `@kwivajs/events` notifications, and functionality gates under `test/functionality/`.

**Spec:**

- `docs/features/studio.md`
- `docs/framework/07-feature-catalog.md`
- `docs/framework/06-package-map.md`
- `docs/framework/project-structure.md`
- `docs/framework/adr/ADR-0009-definex-surface-covenant.md`
- `docs/framework/adr/ADR-0013-convention-based-assembly.md`
- `docs/framework/adr/ADR-0024-shared-boot-seam.md`
- `docs/research/11-laravel.md`
- `docs/integrations/neon.md`
- `docs/integrations/cloudflare.md`

**Document map:** This file covers the separately installed Admin panel builder. See `docs/features/studio.md` for the in-built, opt-in embedded UI engine, `docs/features/cms.md` for the separately installed CMS package built on Admin, `docs/features/cloud.md` for the hosted control plane, and `docs/features/ai-builder.md` for the Lovable-like app builder.

**Audience and outcome:** This plan is for framework and package maintainers. After implementation, an app installs `@kwivajs/admin`, enables `src/config/admin.ts`, declares panels and resources with `defineX` factories, and gets a polished back office with resources, forms, tables, actions, lenses, metrics, widgets, dashboards, and policies. The same generated Admin UI works in local Bun, Neon Functions, and Cloudflare Workers builds.

## Global Constraints

- Runtime and package manager are Bun 1.4.0. Use `bun install`, `bun test`, and `bun x`.
- Studio is in-built and opt-in. It is enabled with `src/config/studio.ts` and its generated screen engine is available to installed packages. Admin is a separate package and is never merged into the framework core.
- App code imports only `@kwivajs/*`. Base UI, Tailwind, React, Elysia, Eden, TanStack Query, Kysely, PGLite, Bun.SQL, evlog, Keyv, files-sdk, and MCP SDK imports stay in their owning packages.
- Every public app-facing construct ships as a `defineX` factory plus a `kwiva make:<construct>` generator. The const name is the identity and uses the required suffix.
- The `@kwivajs/*` package dependency graph is strictly acyclic. `@kwivajs/core` has zero `@kwivajs/*` dependencies. No package depends on `@kwivajs/cli`.
- The model IR is frozen and additive-only. `MODEL_IR_VERSION` remains `1`. Admin consumes model references; it does not change their core shape.
- Configuration uses one `defineConfig` file per section under `src/config/`, with file name equal to the section key.
- Public barrel exports are additive-only. Existing symbols are never removed or renamed in additive work.
- New source files are at most 400 lines. New non-test functions are at most 80 lines. Baselines may only shrink.
- Every domain folder under `packages/*/src/` has an `index.ts`.
- Logging in framework runtime code goes through `@kwivajs/core`’s logger. Do not add ad-hoc `console.log`.
- Generated source contains no timestamps, absolute local paths, credentials, connection strings, provider tokens, or management API secrets.
- Admin never imports a provider SDK or management client. Provider build packages only inject generated app artifacts.
- Admin does not replace Kwiva auth, policies, gates, tenancy, or the existing REST surface.
- Every rendered panel, resource, action, lens, metric, widget, tool, page, and notification is authorized on the server. UI hiding is cosmetic only.
- V1 descriptors are compiled from TypeScript source. V1 does not execute arbitrary UI configuration stored in the database.
- V1 lenses and metrics use typed, whitelisted query descriptors. They are not raw SQL escape hatches.
- Admin does not manage Neon or Cloudflare projects, branches, domains, deployments, secrets, or billing.

---

## 0. Product boundary

Kwiva Admin is an optional, separately installed package that provides a curated back-office experience inside a Kwiva app. It is mounted at `/admin` by default, with additional panels mounted at their declared base paths. It uses the app’s session, policies, tenant context, REST surface, and UI kit.

Admin is not any of the following:

- A separately deployed admin application.
- A replacement for the in-built Studio surface.
- A second CRUD framework.
- A visual layout editor or runtime UI descriptor store.
- A provider dashboard for Neon, Cloudflare, domains, deployments, or secrets.
- An AI chat that edits source code.
- A content authoring system. That is the role of the separately installed `@kwivajs/cms` package.
- A plugin runtime. CMS extension families register Admin panels and pages through Admin primitives; they do not introduce a second UI descriptor system.
- A hosted product. That is the role of Kwiva Cloud.

| Concern                                                                | Owner                               | Packaging            | Document                      |
| ---------------------------------------------------------------------- | ----------------------------------- | -------------------- | ----------------------------- |
| Embedded generated CRUD and ops UI derived from the model IR           | `@kwivajs/studio`                   | In-built, opt-in     | `docs/features/studio.md`     |
| Curated back-office panels, resources, actions, lenses, metrics, tools | `@kwivajs/admin`                    | Separate package     | This plan                     |
| Content authoring and delivery                                         | `@kwivajs/cms`                      | Separate package     | `docs/features/cms.md`        |
| CMS extension panels (commerce, forms, SEO, security, backups, etc.)   | `@kwivajs/cms-*`                    | Separate packages    | `docs/features/cms.md`        |
| Hosted projects, deployments, domains, security, observability         | `@kwivajs/cloud`, `@kwivajs/deploy` | Hosted product       | `docs/features/cloud.md`      |
| Prompt-to-app generation                                               | `@kwivajs/ai`                       | Cloud-hosted builder | `docs/features/ai-builder.md` |

### 0.1 Relationship to Studio

Studio is the in-built, opt-in generated UI engine. Admin is a consumer of that engine.

- Studio’s manifest compiler derives CRUD descriptors from models.
- Admin adds declarative composition: panels, resources, fields, actions, filters, lenses, metrics, widgets, tools, pages, and notifications.
- Admin lowers that composition into Studio-compatible screen descriptors and generated Admin pages.
- If Studio is enabled and both surfaces claim the same model, the Admin conflict policy decides what happens. The default is `admin-wins-redirect-studio`, so the old Studio URL redirects to the Admin resource and only one CRUD implementation is shipped.
- If Studio is disabled, Admin still works by generating its own pages from the same Studio screen engine primitives. No `/studio` route is mounted.

The word cloud in this plan means only a deployment target of the same app. When the app runs on Neon Functions or Cloudflare Workers, its Admin UI ships with it.

## 1. Reading order

Read these documents in order before implementing a wave:

1. `docs/features/studio.md` for the in-built generated-screen guarantees and generated artifact names.
2. `docs/research/11-laravel.md` for the Nova and Laravel-shaped DX reference.
3. `docs/framework/07-feature-catalog.md` for `defineX` and `make:` rules.
4. `docs/framework/06-package-map.md` for the current package graph.
5. `docs/framework/adr/ADR-0009-definex-surface-covenant.md` for factory and engine-seal rules.
6. `docs/framework/adr/ADR-0013-convention-based-assembly.md` for config and default-folder conventions.
7. `docs/framework/adr/ADR-0024-shared-boot-seam.md` for dev and test boot orchestration.
8. `docs/features/cms.md` before starting AD7 if CMS descriptor integration is in scope.
9. The wave in section 7 that is being implemented.

## 2. Objective

Build a panel builder that satisfies eight promises:

1. **Fast back office:** a developer installs one package, enables one config section, and gets a polished admin panel.
2. **No duplicate CRUD:** Admin curates and replaces Studio CRUD for claimed models rather than shipping a second CRUD stack.
3. **No authorization bypass:** every render and action checks abilities on the server. UI hiding is cosmetic only.
4. **Typed descriptors:** panels, resources, actions, lenses, metrics, and widgets are TypeScript factories, not untyped runtime configuration.
5. **Nova/Filament feature depth:** resources, actions, filters, lenses, metrics, custom tools, custom fields, search, notifications, inline relationships, conditional fields, multiple panels, schemas, tables, forms, infolists, and widgets.
6. **One app in every runtime:** the same Admin manifest and assets work under Bun dev, Neon Functions, and Cloudflare Workers.
7. **Brandable but replaceable:** apps can override tokens, navigation, fields, tables, actions, widgets, whole pages, and tools.
8. **Separately installed:** `@kwivajs/admin` is never required by framework core and is never required by apps that only use Studio.

Include as much as possible by designing the full inventory now, tagging every item with a tier and wave, and shipping V1 and V1.x in contiguous waves. Later features stay behind explicit adapters so they do not distort V1.

## 3. Current-state findings

### 3.1 Packages

The active repo has 19 packages:

```text
@kwivajs/core, @kwivajs/data, @kwivajs/http, @kwivajs/auth, @kwivajs/client,
@kwivajs/ui, @kwivajs/jobs, @kwivajs/events, @kwivajs/mail, @kwivajs/cli,
@kwivajs/testing, @kwivajs/storage, @kwivajs/search, @kwivajs/mcp,
@kwivajs/auth, @kwivajs/jobs-pg-boss, @kwivajs/mail-resend,
@kwivajs/mail-smtp, @kwivajs/store-redis
```

The provider packages are config-selected adapters with internal builders and
installers; none is an app-facing `defineX` factory.

The following packages are proposed or planned and do not exist yet:

```text
@kwivajs/ui-kit
@kwivajs/studio
@kwivajs/admin
@kwivajs/cms
@kwivajs/deploy
@kwivajs/cloud
@kwivajs/ai
@kwivajs/neon
@kwivajs/cloudflare
```

Studio is in-built and opt-in in product terms. It remains a framework-owned package in the implementation plan, but apps enable its surface through `src/config/studio.ts` and do not install a separate product. Admin and CMS are separately installed packages.

### 3.2 Studio seams to consume

`docs/features/studio.md` defines:

- `StudioManifest` schema version 1.
- Generated artifacts under `src/.kwiva/`:
  - `studio.manifest.gen.ts`
  - `studio.server.gen.ts`
  - `studio-pages.gen.ts`
  - `studio.assets.gen.ts`
  - `entry.studio.tsx`
- Factories:
  - `defineStudioScreen`
  - `defineStudioAction`
  - `defineStudioWidget`
- Core opaque unit kinds:
  - `studioScreens`
  - `studioActions`
  - `studioWidgets`
- Server controller through `@kwivajs/studio/server`.
- Per-model abilities derived from the pluralized model segment.
- Tenant filtering from `currentTenant()` and `tenantField`.
- Audit sink for create, update, delete, restore, purge, impersonation, and tenant bypass.

Admin must reuse these seams. It must not fork them.

### 3.3 Generator conventions

`packages/cli/src/make/registry.ts` defines `MakeKind`, `MakeTarget`, and `MAKE_TARGETS`. `packages/cli/src/make/generator.ts` provides:

- `planConstruct(kind, rawName, now)` — pure path and template computation.
- `writeConstruct(root, kind, rawName, now)` — writes to the default folder and refuses to overwrite.

Current rules:

- kebab-case file names.
- PascalCase const names.
- catalog suffix on the const.
- deterministic templates.
- UTC-orderable timestamps only for migrations.

All Admin generators must use these helpers or an approved reviewed facade.

### 3.4 Existing gates

Current exact gate commands:

```bash
bun run typecheck
bun run test
bun run build
bun test test/functionality/ --path-ignore-patterns="archive"
bun run ci
```

Important gate facts:

- `engine-imports.test.ts` has no Admin engine because Admin introduces no new engine.
- `graph.test.ts` has `KNOWN_UNUSED` with exactly four entries and that list may only shrink.
- `barrel-surface.test.ts` snapshots exports per entry point and is additive-only.
- `size-budget.test.ts` uses 400 lines per file and 80 lines per function; the file baseline has zero exceptions.
- `folder-convention.test.ts` has an empty `missingIndex` baseline.

### 3.5 Reference feature reconciliation

| Reference feature                           | Source   | Kwiva Admin response                                                             |
| ------------------------------------------- | -------- | -------------------------------------------------------------------------------- |
| Resource management with all relation types | Nova     | `defineAdminResource` compiles to Studio screen descriptors and relation panels. |
| Actions, including queued actions           | Nova     | `defineAdminAction` with sync or queued execution through `@kwivajs/jobs`.       |
| Filters and soft-deleted resource filter    | Nova     | `defineAdminFilter`; trashed state comes from model IR and Studio.               |
| Lenses with custom query control            | Nova     | `defineAdminLens` with typed, whitelisted query descriptors.                     |
| Metrics and cards                           | Nova     | `defineAdminMetric` and `defineAdminWidget`.                                     |
| Custom tools                                | Nova     | `defineAdminTool` with generated route shell.                                    |
| Authorization integrated with policies      | Nova     | Reuse `@kwivajs/auth` abilities; no separate admin role string.                  |
| Custom fields                               | Nova     | `defineAdminField`; packaged custom fields are V1.x.                             |
| Powerful search                             | Nova     | Additive REST query contract from Studio S4 plus Postgres FTS where configured.  |
| Notifications                               | Nova     | `defineAdminNotification` over events, mail, and in-app toast/region.            |
| Inline relationships                        | Nova     | Inline relation editors for `belongsTo`, `hasMany`, `manyToMany` in V1.          |
| Conditional fields                          | Nova     | Field visibility descriptors evaluated server-side and mirrored in UI.           |
| Panel builder and multiple panels           | Filament | `defineAdminPanel` with independent base path, guard, and navigation.            |
| Schemas, forms, infolists, tables, actions  | Filament | Admin descriptors compile to UI-kit patterns; no new UI engine.                  |
| Widgets and dashboard                       | Filament | `defineAdminWidget` plus generated dashboard.                                    |
| Token-based styling                         | Filament | Theme tokens in `@kwivajs/ui-kit`; no separate CSS engine.                       |
| Plugin ecosystem                            | Filament | App-local custom fields/tools in V1; packaged extensions in V1.x.                |

### 3.6 ADR numbering conflict

ADR-0025 is the accepted numbering registry
(`docs/framework/adr/ADR-0025-adr-numbering-registry.md`). The conflict between
Cloudflare, modules, Studio, CMS, Cloud, and AI builder proposals is resolved
there: Admin owns ADR-0074 through ADR-0079. Do not hard-code ADR numbers in
source code.

## 4. Target product

### 4.1 Product shape

Default route tree:

```text
/admin
/admin/{resource}
/admin/{resource}/new
/admin/{resource}/:id
/admin/{resource}/:id/edit
/admin/{resource}/lens/{lens}
/admin/tools/{tool}
/admin/pages/{page}
/admin/notifications
/admin/audit
```

Additional panels declare their own base paths:

```text
/support
/support/{resource}
/partner
/partner/{resource}
```

Admin is a separate client chunk loaded only for Admin routes. Public pages do not pay for forms, tables, charts, or command palette code.

### 4.2 Feature tiers

| Tier  | Meaning                              | Examples                                                                                                                                                                                        |
| ----- | ------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| V1    | Required for first release           | Shell, panels, resources, fields, forms, tables, filters, lenses, actions, metrics, widgets, tools, pages, notifications, policies, tenancy, audit, Studio lowering, generated artifact parity. |
| V1.x  | Same architecture, additive adapters | Packaged custom fields, packaged tools, saved lenses with server persistence, raw read-only lens behind explicit ability, impersonation, broadcast notifications, extension package registry.   |
| Later | Opt-in or dependent on future seams  | Visual layout editor, runtime-stored UI descriptors, cross-app admin federation, provider account administration, plugin marketplace.                                                           |

Interpretation of include as much as possible: design the full inventory now, ship V1 and V1.x in contiguous waves, and leave Later features behind adapters so they do not distort V1.

### 4.3 Non-goals

- No separate admin app deployment.
- No replacement for the in-built `/studio` surface.
- No second CRUD engine.
- No runtime UI descriptor store in V1.
- No raw SQL lenses or metrics in V1.
- No model-IR breaking changes.
- No direct Elysia, Eden, TanStack Query, Kysely, PGLite, Bun.SQL, evlog, Keyv, files-sdk, Base UI, or Tailwind imports outside their owner package.
- No Bun runtime imports in browser code or deployed server bundles.
- No runtime disk discovery in deployed bundles.
- No secrets, connection strings, provider tokens, or management credentials in generated manifests, config, or audit rows.
- No provider account, project, branch, domain, deployment, secret, or billing management.
- No AI generation UI. The AI builder may emit Admin descriptors as reviewed patches; Admin does not host the builder.

## 5. Architecture

### 5.1 Package graph

Admin is a separate package. Arrows mean depends on.

```text
@kwivajs/admin → @kwivajs/studio
             → @kwivajs/ui-kit
             → @kwivajs/core
             → @kwivajs/auth
             → @kwivajs/client
             → @kwivajs/data
             → @kwivajs/http
             → @kwivajs/jobs
             → @kwivajs/events
             → @kwivajs/mail

@kwivajs/cli     → @kwivajs/admin/manifest, @kwivajs/admin/build
@kwivajs/testing → @kwivajs/admin
@kwivajs/cms     → @kwivajs/admin
provider builds → generated artifacts only
```

Rules:

- `@kwivajs/admin` is not a dependency of `@kwivajs/core`, `@kwivajs/studio`, or any provider package.
- `@kwivajs/admin` never imports `@kwivajs/cli`, `@kwivajs/cloud`, `@kwivajs/neon`, or `@kwivajs/cloudflare`.
- `@kwivajs/cli` imports only the pure `/manifest` and `/build` subpaths for deterministic generation.
- `@kwivajs/testing` may import `@kwivajs/admin/server` for boot-seam validation and controller registration.
- Provider build packages inject generated Admin source with `Bun.build({ files })`, the same mechanism used for Studio.
- Adding opaque Admin unit kinds to `@kwivajs/core` is additive and engine-free.

### 5.2 Public subpaths

| Subpath                   | Runtime            | Exports                                                                                                                                                                                                                                                                 | Rule                                                                                                            |
| ------------------------- | ------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| `@kwivajs/admin`          | Browser and SSR    | `defineAdminPanel`, `defineAdminResource`, `defineAdminField`, `defineAdminAction`, `defineAdminFilter`, `defineAdminLens`, `defineAdminMetric`, `defineAdminWidget`, `defineAdminPage`, `defineAdminTool`, `defineAdminNotification`, shell components, helpers, types | Browser-safe. No `node:*`, no `bun`, no DB, no secrets.                                                         |
| `@kwivajs/admin/manifest` | Browser and server | `AdminManifest`, descriptor builders, merge and dedupe helpers, validation for generated source                                                                                                                                                                         | Pure and deterministic. No React-only types in server-critical paths.                                           |
| `@kwivajs/admin/server`   | Server only        | `createAdminController`, config validation, adapter interfaces, action runner, audit sink, policy scoping                                                                                                                                                               | May use `@kwivajs/http`, `@kwivajs/data`, auth, jobs, events, mail. No Bun-specific import and no provider SDK. |
| `@kwivajs/admin/build`    | Build time         | Deterministic codegen descriptors and asset descriptor                                                                                                                                                                                                                  | Owns no engine. No React imports. Consumed by CLI and provider builds through generated output.                 |

Do not put server-only code in `@kwivajs/admin` or browser components in `@kwivajs/admin/server`. The barrel-surface gate snapshots all entry points.

### 5.3 File and artifact map

```text
packages/admin/
├── package.json
├── tsconfig.json
├── README.md
├── src/
│   ├── index.ts
│   ├── manifest/
│   │   ├── index.ts
│   │   ├── admin-manifest.ts
│   │   ├── descriptor-builders.ts
│   │   ├── merge.ts
│   │   └── validate.ts
│   ├── panels/
│   │   ├── index.ts
│   │   ├── define-admin-panel.ts
│   │   └── panel-registry.ts
│   ├── resources/
│   │   ├── index.ts
│   │   ├── define-admin-resource.ts
│   │   ├── model-binding.ts
│   │   └── relation-modes.ts
│   ├── fields/
│   │   ├── index.ts
│   │   ├── define-admin-field.ts
│   │   ├── field-kind-map.ts
│   │   └── conditional.ts
│   ├── actions/
│   │   ├── index.ts
│   │   ├── define-admin-action.ts
│   │   ├── action-runner.ts
│   │   └── queued-actions.ts
│   ├── filters/
│   │   ├── index.ts
│   │   └── define-admin-filter.ts
│   ├── lenses/
│   │   ├── index.ts
│   │   ├── define-admin-lens.ts
│   │   └── query-descriptor.ts
│   ├── metrics/
│   │   ├── index.ts
│   │   ├── define-admin-metric.ts
│   │   └── aggregation-descriptor.ts
│   ├── widgets/
│   │   ├── index.ts
│   │   └── define-admin-widget.ts
│   ├── pages/
│   │   ├── index.ts
│   │   └── define-admin-page.ts
│   ├── tools/
│   │   ├── index.ts
│   │   └── define-admin-tool.ts
│   ├── notifications/
│   │   ├── index.ts
│   │   └── define-admin-notification.ts
│   ├── shell/
│   │   ├── index.ts
│   │   ├── AdminShell.tsx
│   │   ├── Sidebar.tsx
│   │   ├── Topbar.tsx
│   │   ├── Breadcrumbs.tsx
│   │   └── CommandPalette.tsx
│   ├── crud/
│   │   ├── index.ts
│   │   ├── ResourceList.tsx
│   │   ├── ResourceForm.tsx
│   │   └── ResourceDetail.tsx
│   ├── server/
│   │   ├── index.ts
│   │   ├── admin-config.ts
│   │   ├── controller.ts
│   │   ├── policy-scope.ts
│   │   ├── audit.ts
│   │   └── adapters.ts
│   └── build/
│       ├── index.ts
│       └── asset-descriptor.ts
```

Generated app artifacts:

```text
src/.kwiva/admin.manifest.gen.ts
src/.kwiva/admin.server.gen.ts
src/.kwiva/admin-pages.gen.ts
src/.kwiva/admin.assets.gen.ts
src/.kwiva/entry.admin.tsx
dist/admin.js
dist/admin.css
```

Provider builds inject generated modules only. They never import `@kwivajs/admin` runtime code into build packages.

### 5.4 Config section

Default file: `src/config/admin.ts`.

```ts
import { defineConfig } from "@kwivajs/core";

export default defineConfig<AdminConfig>({
  enabled: true,
  title: "Operations",
  defaultPanel: "OperationsPanel",
  auth: {
    ability: "admin.access",
    tenantBypassAbility: "admin.tenant.bypass",
  },
  navigation: {
    style: "sidebar",
    showCommandPalette: true,
  },
  studio: {
    integration: "manifest-only",
    conflictPolicy: "admin-wins-redirect-studio",
  },
  audit: {
    enabled: true,
    redact: ["password", "token", "secret"],
  },
  assets: {
    prefix: "/assets/admin",
  },
});
```

Rules:

- One config section per file, matching ADR-0013.
- `enabled: false` is a true no-op.
- `defaultPanel` must reference a discovered panel const.
- `studio.integration` accepts:
  - `manifest-only` — use Studio compiler; do not require `/studio` routes.
  - `mount` — require `studio.enabled` and apply `conflictPolicy`.
  - `disabled` — Admin generates standalone pages without mounting Studio.
- `conflictPolicy` accepts:
  - `admin-wins-redirect-studio` — default.
  - `admin-wins-suppress-studio`.
  - `coexist` — allowed only when a Studio screen explicitly opts in.
- Absent abilities deny access.

### 5.5 App-facing factories

All factories use convention-based naming. The const name is the identity and must end with the construct suffix. The first argument may be a model or panel reference; that is not a string name argument.

```ts
// src/app/admin/resources/posts-admin-resource.ts
import { defineAdminResource } from "@kwivajs/admin";
import { Post } from "../../models/post";
import { OperationsPanel } from "../panels/operations-admin-panel";

export const PostsAdminResource = defineAdminResource(Post, {
  panel: OperationsPanel,
  navigation: { group: "Content", order: 10, icon: "document" },
  fields: {
    title: { label: "Headline", table: true, search: true },
    status: { filter: true },
    body: { hideInTable: true, form: "document" },
  },
  relationships: {
    author: { mode: "inline" },
    tags: { mode: "picker" },
  },
  actions: [PublishPostsAdminAction],
  filters: [StatusAdminFilter],
  lenses: [RecentlyUpdatedAdminLens],
  metrics: [PostsPerMonthAdminMetric],
});
```

```ts
// src/app/admin/actions/publish-posts-admin-action.ts
import { defineAdminAction } from "@kwivajs/admin";

export const PublishPostsAdminAction = defineAdminAction({
  label: "Publish",
  ability: "posts.publish",
  scope: "bulk",
  confirm: { title: "Publish selected posts?" },
  queued: true,
  run: async ({ client, selected, notify }) => {
    await Promise.all(selected.map((row) => client.posts.publish(row.id)));
    notify.success("Published");
  },
});
```

Every factory has a `make:` target:

| Factory                   | Suffix         | Folder                        | Generator                              |
| ------------------------- | -------------- | ----------------------------- | -------------------------------------- |
| `defineAdminPanel`        | `Panel`        | `src/app/admin/panels`        | `kwiva make:admin-panel <Name>`        |
| `defineAdminResource`     | `Resource`     | `src/app/admin/resources`     | `kwiva make:admin-resource <Model>`    |
| `defineAdminField`        | `Field`        | `src/app/admin/fields`        | `kwiva make:admin-field <Name>`        |
| `defineAdminAction`       | `Action`       | `src/app/admin/actions`       | `kwiva make:admin-action <Name>`       |
| `defineAdminFilter`       | `Filter`       | `src/app/admin/filters`       | `kwiva make:admin-filter <Name>`       |
| `defineAdminLens`         | `Lens`         | `src/app/admin/lenses`        | `kwiva make:admin-lens <Name>`         |
| `defineAdminMetric`       | `Metric`       | `src/app/admin/metrics`       | `kwiva make:admin-metric <Name>`       |
| `defineAdminWidget`       | `Widget`       | `src/app/admin/widgets`       | `kwiva make:admin-widget <Name>`       |
| `defineAdminPage`         | `Page`         | `src/app/admin/pages`         | `kwiva make:admin-page <Name>`         |
| `defineAdminTool`         | `Tool`         | `src/app/admin/tools`         | `kwiva make:admin-tool <Name>`         |
| `defineAdminNotification` | `Notification` | `src/app/admin/notifications` | `kwiva make:admin-notification <Name>` |

### 5.6 Core records

```ts
export interface AdminManifest {
  readonly schemaVersion: 1;
  readonly panels: readonly AdminPanelDescriptor[];
  readonly resources: readonly AdminResourceDescriptor[];
  readonly fields: readonly AdminFieldDescriptor[];
  readonly actions: readonly AdminActionDescriptor[];
  readonly filters: readonly AdminFilterDescriptor[];
  readonly lenses: readonly AdminLensDescriptor[];
  readonly metrics: readonly AdminMetricDescriptor[];
  readonly widgets: readonly AdminWidgetDescriptor[];
  readonly pages: readonly AdminPageDescriptor[];
  readonly tools: readonly AdminToolDescriptor[];
  readonly notifications: readonly AdminNotificationDescriptor[];
}

export interface AdminPanelDescriptor {
  readonly ref: string;
  readonly basePath: string;
  readonly ability: string;
  readonly title: string;
  readonly order: number;
}

export interface AdminActionRequest {
  readonly id: string;
  readonly actionRef: string;
  readonly panelRef: string;
  readonly resourceRef: string | null;
  readonly subjectIds: readonly string[];
  readonly inputHash: string;
  readonly status: "queued" | "running" | "succeeded" | "failed";
  readonly createdBy: string;
  readonly createdAt: string;
}
```

All descriptors are immutable and deterministically sorted before emission.

### 5.7 Discovery and routing

Add opaque unit kinds to `packages/core/src/app/discover.ts`:

```text
adminPanels
adminResources
adminFields
adminActions
adminFilters
adminLenses
adminMetrics
adminWidgets
adminPages
adminTools
adminNotifications
```

Add matching additive arrays and opaque interfaces to `packages/core/src/app/define-app.ts`. No `@kwivajs/admin` import in core.

`packages/testing/src/boot/boot-app-root.ts` does the real wiring:

1. Validate `config.admin`.
2. Load discovered Admin units.
3. Build `adminManifest` with an explicit option taking precedence over discovery.
4. Create the Admin controller through `@kwivajs/admin/server`.
5. Register generated additive pages.
6. Apply Studio integration and conflict policy.

CLI codegen emits concrete additive pages through `definePage(path, ...)`. Route matching does not depend on a new splat feature.

### 5.8 Security model

1. **Shell guard:** every Admin page and API request calls `can(guard)` from `@kwivajs/auth`. `requireAuth` runs first. An absent ability denies access.
2. **Panel guard:** each panel has its own ability. A user authorized for `/admin` is not automatically authorized for `/support`.
3. **Resource abilities:** derived from Studio model abilities: `{segment}.view`, `.create`, `.update`, `.delete`, `.restore`, `.forceDelete`, `.export`, `.audit`, `.attach`, `.detach`.
4. **Action abilities:** `defineAdminAction.ability` is checked when enqueued and again when queued work executes.
5. **Lens safety:** lenses use whitelisted fields, filters, joins, sorts, and limits. No string SQL in V1.
6. **Metric safety:** metrics use typed aggregation descriptors. No arbitrary SQL in V1.
7. **Tenant scoping:** the server injects `filter.<tenantField>=currentTenant()` for models with `tenantField`. Client-supplied overrides are ignored.
8. **Tenant bypass:** requires `admin.tenant.bypass`, shows a visible banner, and writes an audit row.
9. **Inline relations:** each relation editor checks the related model’s view and attach or detach abilities.
10. **Conditional fields:** visibility is evaluated server-side before validation and persistence. Hidden fields are not trusted on submit.
11. **Audit:** view is not audited by default. Create, update, delete, restore, purge, action, lens export, tenant bypass, and impersonation are audited.
12. **Redaction:** `hidden`, `guarded`, and configured fields are never stored in audit diffs or exports.
13. **CSRF:** reuse existing session and cookie middleware. Admin adds no separate auth path.
14. **No provider access:** Admin never calls a Neon or Cloudflare management API and never reads provider credentials from env or config.

### 5.9 Data flow

```text
defineAdmin* units under default folders
  → core discovery
  → admin.manifest.gen.ts + admin-pages.gen.ts
  → shared boot seam (@kwivajs/testing/boot)
  → Admin controller + additive pages
  → Studio screen engine + UI-kit components
  → typed REST routes + @kwivajs/client hooks
  → policy, tenant, action, audit, and notification middleware on every request
```

Admin is a client of the same REST surface as the app. It does not create a parallel CRUD API. S4 of Studio supplies the additive query contract used by filters, lenses, and search.

### 5.10 Deployment-target parity

- Dev writes generated modules to `src/.kwiva/`.
- `@kwivajs/neon/build` and `@kwivajs/cloudflare/build` inject the same generated source with `Bun.build({ files })`.
- Asset URLs come from the Admin asset manifest, never from disk paths.
- Bundles contain no `bun` specifier, no `node:fs` in browser code, no source-tree path, and no connection string or secret literal.
- Queued actions declare non-durable limitations through capability badges when the host adapter cannot guarantee durability.
- A parity test compares dev-emitted manifest text with injected cloud source.
- Cold-start and size budgets include the Admin manifest and Admin chunk.

## 6. Maximal feature inventory

Every item below is in scope for at least one wave. Bracketed labels show the target tier and wave.

### 6.1 Shell and navigation

- [ ] `/admin` dashboard shell with sidebar, topbar, breadcrumbs, and user menu [V1/AD2]
- [ ] Auto-generated nav tree from panels, resources, tools, and permissions [V1/AD2]
- [ ] Multiple panels with independent base path, title, guard, and theme tokens [V1/AD2]
- [ ] Command palette with resources, actions, tools, and pages [V1/AD2]
- [ ] Responsive sidebar and mobile navigation fallback [V1/AD6]
- [ ] Per-panel dashboard definition [V1/AD5]
- [ ] Deep-linkable empty, loading, forbidden, and not-found states [V1/AD2]

### 6.2 Resources and CRUD

- [ ] One `defineAdminResource` per model reference [V1/AD3]
- [ ] List, detail, create, edit, delete, restore, and purge screens through Studio engine [V1/AD3]
- [ ] Field mapping for every current `FieldKind`; unsupported kinds fail closed [V1/AD3]
- [ ] Relation panels for `belongsTo`, `hasMany`, and `manyToMany` [V1/AD3]
- [ ] `hasOneThrough`, `hasManyThrough`, `morphTo`, and polymorphic relations behind adapter checks [V1.x/AD6]
- [ ] Inline relation editors with relation-specific abilities [V1/AD3]
- [ ] Conditional field visibility descriptors [V1/AD3]
- [ ] Soft-delete trash view and restore [V1/AD3]
- [ ] Resource export with redaction [V1/AD6]

### 6.3 Tables, filters, lenses, and search

- [ ] Typed DataTable columns, sort, pagination, selection, density, and responsive cards [V1/AD4]
- [ ] Filter descriptors from model fields and explicit filters [V1/AD4]
- [ ] Default and named saved views in code [V1/AD4]
- [ ] `defineAdminLens` with whitelisted query fields [V1/AD4]
- [ ] Server-persisted lenses [V1.x/AD7]
- [ ] Additive REST search contract from Studio S4 [V1/AD4]
- [ ] Postgres FTS integration when the model has an additive `search` block [V1/AD4]
- [ ] Bulk selection for actions [V1/AD4]
- [ ] Read-only raw lens behind explicit ability and audit [Later]

### 6.4 Actions and workflows

- [ ] Row, bulk, and global actions [V1/AD5]
- [ ] Confirmation dialogs and danger labels [V1/AD5]
- [ ] Synchronous actions through typed client calls [V1/AD5]
- [ ] Queued actions through `@kwivajs/jobs` [V1/AD5]
- [ ] Action request records and replay protection [V1/AD5]
- [ ] Reauthorization inside queued jobs [V1/AD5]
- [ ] Action audit rows with redacted input diffs [V1/AD5]
- [ ] Multi-step workflow actions with persisted state [Later]

### 6.5 Metrics, widgets, and dashboards

- [ ] `defineAdminMetric` with typed count, sum, average, min, max, and ratio aggregations [V1/AD5]
- [ ] `defineAdminWidget` with server-loaded data and typed render props [V1/AD5]
- [ ] Dashboard grid with widget ordering and abilities [V1/AD5]
- [ ] Charts from a Kwiva-owned renderer, no unsealed chart engine [V1/AD5]
- [ ] Table widgets [V1/AD5]
- [ ] Broadcast notification widgets [V1.x/AD7]

### 6.6 Custom pages, tools, and notifications

- [ ] `defineAdminPage` for standalone custom screens [V1/AD6]
- [ ] `defineAdminTool` for generated custom tool shells [V1/AD6]
- [ ] In-app notification center [V1/AD5]
- [ ] Flash notifications [V1/AD5]
- [ ] Database notifications through `@kwivajs/data` [V1/AD5]
- [ ] Mail notifications through `@kwivajs/mail` [V1.x/AD7]
- [ ] Broadcast notifications through `@kwivajs/http` channels [V1.x/AD7]

### 6.7 Customization and extensions

- [ ] Token-based theming through `@kwivajs/ui-kit` [V1/AD2]
- [ ] Navigation overrides [V1/AD2]
- [ ] Field, table, and form overrides [V1/AD3]
- [ ] Resource, action, lens, metric, and widget replacement by const reference [V1/AD5]
- [ ] Packaged custom fields [V1.x/AD7]
- [ ] Packaged tools [V1.x/AD7]
- [ ] Admin extension package registry [V1.x/AD7]
- [ ] Visual layout editor [Later]

### 6.8 Security, operations, and parity

- [ ] Server-side ability checks on every unit [V1/AD3]
- [ ] Tenant filter injection and bypass audit [V1/AD3]
- [ ] Audit viewer with filters [V1/AD6]
- [ ] Export redaction [V1/AD6]
- [ ] Accessibility pass: keyboard navigation, focus management, labels, contrast [V1/AD6]
- [ ] Separate Admin chunk and CSS [V1/AD6]
- [ ] Deterministic artifact parity across dev, Neon, and Cloudflare [V1/AD7]
- [ ] AI Builder can emit Admin descriptors as reviewed patches [V1/AD7]
- [ ] CMS can register an Admin panel [V1/AD7]

## 7. Wave plan

Each wave ends with a green local gate, a small changeset, and no provider-management surface. Commit after each listed commit point.

### AD0 — Confirm decisions and spikes

**Files:** no runtime source changes. Update this plan and `docs/framework/adr/` only after decisions are recorded.

**Consumes:** Studio plan, Laravel research, ADR-0009, ADR-0013, ADR-0024, provider ADR reservations.

**Produces:** written decisions that unblock AD1.

- [ ] **Step 1: Confirm package placement.** Record that Studio is in-built and opt-in, while `@kwivajs/admin` is a separate installed package.
- [ ] **Step 2: Confirm the default base path.** Use `/admin` for the primary panel and configurable base paths for additional panels.
- [ ] **Step 3: Confirm the Studio relationship.** Admin compiles through Studio screen descriptors; it does not fork CRUD.
- [ ] **Step 4: Confirm Studio integration modes.** Use `manifest-only`, `mount`, and `disabled` as defined in section 5.4.
- [ ] **Step 5: Confirm default conflict policy.** Use `admin-wins-redirect-studio`.
- [ ] **Step 6: Confirm descriptor policy.** V1 descriptors are source-only; no runtime UI descriptor store.
- [ ] **Step 7: Confirm query safety.** No raw SQL lenses or metrics in V1.
- [ ] **Step 8: Confirm package names and subpaths.** Use `@kwivajs/admin@0.0.1` with `.`, `/manifest`, `/server`, and `/build`.
- [ ] **Step 9: Use the resolved ADR numbering.** Admin draws from ADR-0074
      through ADR-0079 in the ADR-0025 registry.
- [ ] **Step 10: Commit the decision record.**

```bash
git add docs/features/admin.md docs/framework/adr
git commit -m "docs(admin): confirm panel builder scope and decisions"
```

**Gate:** decisions are recorded and no open question blocks AD1.

### AD1 — Contracts, manifest, and generators

**Files:**

- Create `packages/admin/package.json`, `tsconfig.json`, `README.md`.
- Create all domain folders from section 5.3 with `index.ts`.
- Modify `packages/core/src/app/discover.ts` and `define-app.ts`.
- Modify `packages/cli/src/make/registry.ts`, `generator.ts`, and `templates.ts`.
- Modify `test/functionality/graph.test.ts` and `barrel-surface.test.ts` baselines.
- Modify `docs/framework/06-package-map.md` and `docs/framework/07-feature-catalog.md`.

**Interfaces:**

- Consumes: generator conventions and core opaque unit seams.
- Produces: `AdminManifest` schema version 1, eleven factories, eleven generators.

- [ ] **Step 1: Scaffold the package** with all subpaths and domain folders.
- [ ] **Step 2: Implement manifest types and builders** with deterministic sorting and dedupe.
- [ ] **Step 3: Implement `validateAdminManifest`** and export it from `@kwivajs/admin/manifest`.
- [ ] **Step 4: Add opaque core unit kinds** for all eleven Admin construct types. Do not import Admin in core.
- [ ] **Step 5: Add the eleven factories** with suffix validation and frozen return values.
- [ ] **Step 6: Add the eleven CLI generator targets** using existing generator helpers.
- [ ] **Step 7: Add graph and barrel baseline entries.** Existing symbols are never removed.
- [ ] **Step 8: Write tests** for identity, suffix validation, duplicate refs, deterministic merge, and unknown core unit kinds.
- [ ] **Step 9: Run gates.**

```bash
bun test packages/admin packages/cli
bun run typecheck
bun test test/functionality/ --path-ignore-patterns="archive"
bun run ci
```

- [ ] **Step 10: Add the changeset** and commit.

```bash
git add packages/admin packages/core packages/cli test/functionality docs/framework .changeset
git commit -m "feat(admin): add panel builder contracts and generators"
```

**DoD:** all public constructs have factories and generators; manifest emission is deterministic.

### AD2 — Shell, panels, auth, and navigation

**Files:**

- Create `packages/admin/src/panels/`, `shell/`, `server/admin-config.ts`, `server/controller.ts`.
- Create `packages/cli/src/codegen/admin-manifest.ts`, `admin-pages.ts`, `admin-assets.ts`.
- Modify `packages/testing/src/boot/boot-app-root.ts`.

**Interfaces:**

- Consumes: `AdminManifest`, core unit kinds, Studio config and asset manifest.
- Produces: `AdminConfig`, `createAdminController`, generated dashboard and custom page routes.

- [ ] **Step 1: Implement `validateAdminConfig`** in `@kwivajs/admin/server`.
- [ ] **Step 2: Implement `defineAdminPanel`** with base path, ability, title, and order.
- [ ] **Step 3: Implement `createAdminController`** with shell guard and health route.
- [ ] **Step 4: Add CLI codegen** that emits `admin.manifest.gen.ts`, `admin-pages.gen.ts`, `admin.assets.gen.ts`, and `entry.admin.tsx`.
- [ ] **Step 5: Wire client build and dev serving** so the Admin chunk is emitted only when Admin is enabled.
- [ ] **Step 6: Extend the boot seam** with `adminManifest`, validate config, mount controller, and register generated pages. Keep `enabled: false` a true no-op.
- [ ] **Step 7: Implement `AdminShell`, `Sidebar`, `Topbar`, `Breadcrumbs`, and `CommandPalette`.**
- [ ] **Step 8: Implement multiple panels** with independent guards and navigation.
- [ ] **Step 9: Add theme token overrides** through `@kwivajs/ui-kit`.
- [ ] **Step 10: Write tests** for config validation, panel guards, generated routes, deny-by-default, no Studio routes in `manifest-only`, and no Admin chunk on public pages.
- [ ] **Step 11: Run gates and commit.**

```bash
bun test packages/admin packages/cli packages/testing
bun run ci
git add packages/admin packages/cli packages/testing docs/framework .changeset
git commit -m "feat(admin): add shell panels and generated routes"
```

**DoD:** an app boots with two panels, each with independent authorization and no duplicate CRUD.

### AD3 — Resources, fields, relationships, and CRUD

**Files:**

- Modify `packages/admin/src/resources/`, `fields/`, `crud/`.
- Modify CLI lowering from Admin resources to Studio screen descriptors.
- Modify fixture app under `examples/`.

- [ ] **Step 1: Implement `defineAdminResource`** with model reference validation.
- [ ] **Step 2: Implement `defineAdminField`** and field-kind mapping from Studio.
- [ ] **Step 3: Lower each Admin resource** into a Studio-compatible screen descriptor.
- [ ] **Step 4: Generate `/admin/{resource}` CRUD pages** using Studio `CrudPage` and UI-kit patterns.
- [ ] **Step 5: Apply Studio integration conflict policy** to matching `/studio/{model}` routes.
- [ ] **Step 6: Map every `FieldKind`** to a cell and form renderer. Fail closed with a visible unsupported-field state.
- [ ] **Step 7: Implement `belongsTo`, `hasMany`, and `manyToMany` editors first.**
- [ ] **Step 8: Add relation-specific abilities** and tenant scoping to relation queries.
- [ ] **Step 9: Add conditional field visibility** with server-side validation.
- [ ] **Step 10: Add soft-delete trash, restore, and purge screens.**
- [ ] **Step 11: Write field matrix, relation matrix, conflict policy, tenant leak, and policy-binding tests.**
- [ ] **Step 12: Run gates and commit.**

```bash
bun test packages/admin packages/studio packages/data examples
bun run ci
git add packages/admin packages/cli examples .changeset
git commit -m "feat(admin): add resources fields and relationship editing"
```

**DoD:** one resource completes CRUD with inline relations, tenant scoping, and no duplicate Studio CRUD.

### AD4 — Tables, filters, lenses, and search

- [ ] **Step 1: Implement `defineAdminFilter`** and model-field-derived filters.
- [ ] **Step 2: Implement `defineAdminLens`** with typed query descriptors.
- [ ] **Step 3: Add query descriptor validation** for fields, joins, sorts, filters, and limits.
- [ ] **Step 4: Add typed table columns**, sort, pagination, selection, and density.
- [ ] **Step 5: Add code-defined default and named views.**
- [ ] **Step 6: Wire the additive REST query contract from Studio S4.**
- [ ] **Step 7: Wire Postgres FTS** when a model has an additive `search` block.
- [ ] **Step 8: Add bulk selection** for actions.
- [ ] **Step 9: Test unlisted field rejection, sort injection attempts, pagination bounds, and tenant leakage.**
- [ ] **Step 10: Run gates and commit.**

```bash
bun test packages/admin packages/http packages/data
bun run ci
git add packages/admin packages/cli examples .changeset
git commit -m "feat(admin): add filters lenses and search"
```

**DoD:** lenses and filters are safe, typed, and cannot escape policy scope.

### AD5 — Actions, metrics, widgets, and notifications

- [ ] **Step 1: Implement `defineAdminAction`** with row, bulk, and global scopes.
- [ ] **Step 2: Add confirmation dialogs, danger labels, and disabled reasons.**
- [ ] **Step 3: Add sync action execution** through typed client calls.
- [ ] **Step 4: Add queued action execution** through `@kwivajs/jobs`.
- [ ] **Step 5: Add `AdminActionRequest` records** and replay protection.
- [ ] **Step 6: Reauthorize queued actions inside the job before execution.**
- [ ] **Step 7: Implement `defineAdminMetric`** with typed aggregation descriptors.
- [ ] **Step 8: Implement `defineAdminWidget`** and dashboard grid.
- [ ] **Step 9: Implement `defineAdminNotification`** with flash and database channels.
- [ ] **Step 10: Add audit rows** for action, publish-like operations, and sensitive metric exports.
- [ ] **Step 11: Test action replay, queued reauthorization, metric abilities, notification fanout, and audit redaction.**
- [ ] **Step 12: Run gates and commit.**

```bash
bun test packages/admin packages/jobs packages/events packages/mail
bun run ci
git add packages/admin examples .changeset
git commit -m "feat(admin): add actions metrics widgets and notifications"
```

**DoD:** a queued bulk action completes with validation, reauthorization, notification, and audit.

### AD6 — Tools, custom pages, audit, and hardening

- [ ] **Step 1: Implement `defineAdminPage`** and generated custom page routes.
- [ ] **Step 2: Implement `defineAdminTool`** and generated tool shells.
- [ ] **Step 3: Add tool and page abilities.**
- [ ] **Step 4: Add audit viewer with filters.**
- [ ] **Step 5: Add export redaction.**
- [ ] **Step 6: Add `hasOneThrough`, `hasManyThrough`, `morphTo`, and polymorphic relation adapter checks.**
- [ ] **Step 7: Add accessibility pass** for keyboard navigation, focus management, labels, and contrast.
- [ ] **Step 8: Split Admin client chunk and CSS from public entry.**
- [ ] **Step 9: Add cold-start and bundle-size checks.**
- [ ] **Step 10: Test tool abilities, page abilities, export redaction, relation adapters, and chunk isolation.**
- [ ] **Step 11: Run gates and commit.**

```bash
bun test packages/admin packages/ui-kit
bun run ci
git add packages/admin examples .changeset
git commit -m "feat(admin): add tools audit and hardening"
```

**DoD:** Admin code does not load on public routes and all custom surfaces are gated.

### AD7 — Ecosystem, parity, and release

- [ ] **Step 1: Add packaged custom field and tool extension contracts.**
- [ ] **Step 2: Add saved lenses with server persistence.**
- [ ] **Step 3: Add mail and broadcast notification adapters.**
- [ ] **Step 4: Register CMS as an Admin panel** through the CMS package seam.
- [ ] **Step 5: Add AI Builder generation targets** for Admin descriptors.
- [ ] **Step 6: Emit identical generated Admin source** in dev, Neon, and Cloudflare builds.
- [ ] **Step 7: Add parity tests** comparing dev and injected manifest text.
- [ ] **Step 8: Verify no `node:fs`, `bun`, secrets, or absolute paths** in browser or deployed server bundles.
- [ ] **Step 9: Update all docs, package map, feature catalog, project structure, and changesets.**
- [ ] **Step 10: Run full CI and commit.**

```bash
bun run ci
git add packages/admin packages/cli packages/testing docs .changeset
git commit -m "feat(admin): complete parity docs and release"
```

**DoD:** green full gate and one deployed fixture app with a working `/admin`.

## 8. Verification matrix

```bash
bun test packages/admin
bun test packages/studio
bun test packages/cli
bun test packages/testing
bun run typecheck
bun test test/functionality/ --path-ignore-patterns="archive"
bun run ci
```

Required E2E checks:

- [ ] Two panels boot with independent guards.
- [ ] Deny-by-default blocks unprivileged users.
- [ ] Admin resource redirects or suppresses the matching Studio route according to config.
- [ ] Tenant filters cannot be overridden by client input.
- [ ] Lens cannot reference an unlisted field or join.
- [ ] Metric cannot execute without its ability.
- [ ] Queued action rechecks ability before executing.
- [ ] Action replay is rejected.
- [ ] Export redacts guarded fields.
- [ ] Custom tool and page abilities are enforced.
- [ ] Generated manifest is byte-stable across runs.
- [ ] Dev and injected provider bundles match.
- [ ] Admin chunk is absent from public pages.
- [ ] No provider credentials appear in generated artifacts or audit rows.

## 9. Documentation and release updates

- [ ] `docs/framework/06-package-map.md`: add `@kwivajs/admin`, its subpaths, ownership, and dependency edges.
- [ ] `docs/framework/07-feature-catalog.md`: add all Admin factories with suffixes, folders, and generators.
- [ ] `docs/framework/project-structure.md`: add `src/app/admin/*` and `src/config/admin.ts`.
- [ ] `docs/features/studio.md`: link to Admin and document Studio lowering.
- [ ] `docs/features/cms.md`: link to Admin as the panel foundation, including CMS extension family panels and Admin primitives.
- [ ] `docs/features/cloud.md`: state that Cloud deploys apps containing Admin but does not host Admin.
- [ ] `docs/features/ai-builder.md`: add Admin descriptors to the allowed generation catalog.
- [ ] `packages/admin/README.md`: package overview and quick start.
- [ ] Changesets for `core`, `cli`, `testing`, and new `admin`.

## 10. ADRs to add

Allocate these from ADR-0074 through ADR-0079 in the ADR-0025 registry. The
numbers below are planning labels only.

- `ADR — Kwiva Admin panel builder`
- `ADR — Admin manifest schema and Studio lowering`
- `ADR — Admin action, lens, and metric descriptor model`
- `ADR — Multi-panel authorization and tenant scoping`
- `ADR — Admin generated artifact parity`
- `ADR — Admin notifications and queued actions`

## 11. Risks and mitigations

| Risk                                              | Mitigation                                                        |
| ------------------------------------------------- | ----------------------------------------------------------------- |
| Admin duplicates Studio CRUD                      | Explicit ownership map; Admin wins by default with redirect       |
| Runtime descriptors reintroduce unsafe dynamic UI | V1 descriptors are compiled from source only                      |
| Lens or metric becomes raw SQL escape hatch       | Whitelisted typed query descriptors                               |
| Queued action replays stale permission            | Reauthorize inside job                                            |
| Multiple panels leak context                      | Panel guard, tenant scope, and audit on every request             |
| Bundle size grows public pages                    | Separate Admin entry and asset manifest                           |
| Barrel surface expands too quickly                | Additive-only snapshots and narrow entry points                   |
| Studio opt-in creates ambiguity                   | Explicit `studio.integration` modes with actionable config errors |
| Polymorphic relations exceed adapters             | Fail closed with visible unsupported state                        |

## 12. Open decisions

- [ ] Final default base path: `/admin`.
- [ ] Final Studio conflict policy: `admin-wins-redirect-studio`.
- [ ] Whether packaged custom fields are V1.x or V2.
- [ ] Whether read-only raw SQL lenses are ever allowed.
- [ ] Which relation kinds are fully supported in V1 beyond the first three.
- [ ] Exact notification channels in V1.
- [ ] Whether Admin extension packages need a separate ADR before V1.x.
- [ ] Final ADR numbers after global allocation.

## 13. Final definition of done

Admin is complete when all of the following are true:

1. `@kwivajs/admin` is a separately installed package with `.`, `/manifest`, `/server`, and `/build` subpaths.
2. Studio remains in-built and opt-in; Admin consumes its compiler without forking CRUD.
3. Every public Admin construct has a `defineX` factory and a `kwiva make:*` generator.
4. The Admin manifest is deterministic, validated, and additive-only.
5. Panels, resources, fields, filters, lenses, actions, metrics, widgets, pages, tools, and notifications all enforce abilities server-side.
6. Admin does not duplicate Studio CRUD for claimed models.
7. Tenant scoping, audit, redaction, and queued action reauthorization are covered by tests.
8. Dev, Neon, and Cloudflare builds inject identical generated Admin artifacts.
9. Admin assets are isolated from public pages.
10. Documentation, package map, feature catalog, project structure, ADRs, and changesets are updated.
11. `bun run ci` is green.

## 14. Verification register

```bash
bun run ci
bun test test/functionality/ --path-ignore-patterns="archive"
```

Recorded here after implementation:

- [ ] Typecheck exit status: pending.
- [ ] Package tests exit status: pending.
- [ ] Build exit status: pending.
- [ ] Functionality suite exit status: pending.
- [ ] Full CI exit status: pending.
- [ ] Deployed fixture result: pending.
