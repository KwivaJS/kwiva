# Kwiva Studio Implementation Plan

> **SUPERSEDED — 2026-11-28.** `@kwivajs/studio` is merged into `@kwivajs/panel`.
> This document is kept only as historical rationale for the generated-screen
> guarantees. The canonical plans are `docs/features/panel.md` (composition,
> routes, security, ops) and `docs/features/ui-kit.md` (shadcn components,
> Phosphor icons, tokens). Its ADR block was merged into ADR-0066–ADR-0079 by
> amendment to `docs/framework/adr/ADR-0025-adr-numbering-registry.md`.

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build Kwiva Studio as the in-built, opt-in generated operations UI for Kwiva apps, derived from the frozen model IR, policy- and tenant-aware by default, and portable to local Bun, Neon Functions, and Cloudflare Workers bundles.

**Architecture:** Add `@kwivajs/ui-kit` as the sole owner of Base UI and Tailwind, and `@kwivajs/studio` as a thin generated-screen package with browser, manifest, and server subpaths. CLI codegen emits deterministic manifests and concrete `definePage` routes into `src/.kwiva/`; the shared boot seam mounts them; deployment builds inject the same generated source through `Bun.build({ files })`. Studio is a client of the app's generated REST surface and never becomes a separate hosted control plane. Studio ships with the framework but is opt-in through `src/config/studio.ts`; separately installed `@kwivajs/admin` and `@kwivajs/cms` consume its screen engine instead of forking CRUD.

**Tech Stack:** Bun 1.4.0, strict TypeScript, React with `@kwivajs/ui`, candidate Base UI package pinned in S0, Tailwind v4 candidate pinned in S0, `Bun.build`, `@kwivajs/core` model IR, `@kwivajs/client` hooks, `@kwivajs/testing/boot`, Elysia routes through `@kwivajs/http`, and functionality gates under `test/functionality/`.

**Spec:**

- `archive/docs/framework/platform/04-studio.md`
- `archive/docs/framework/frontend/04-ui-library.md`
- `docs/framework/adr/ADR-0009-definex-surface-covenant.md`
- `docs/framework/adr/ADR-0013-convention-based-assembly.md`
- `docs/framework/adr/ADR-0024-shared-boot-seam.md`
- `docs/integrations/neon.md`
- `docs/integrations/cloudflare.md`

**Document map:** This file covers only the in-built, opt-in embedded app UI. See `docs/features/admin.md` for the separately installed panel builder, `docs/features/cms.md` for the separately installed CMS package, `docs/features/cloud.md` for the hosted Kwiva Cloud control plane, and `docs/features/ai-builder.md` for the Lovable-like app builder.

**Audience and outcome:** This plan is for framework maintainers. After implementing it, a developer enables `studio` in one config file, runs `kwiva dev`, and gets generated CRUD and ops screens inside that app. The same screens ship when the app is deployed to Neon or Cloudflare.

## Global Constraints

- Runtime and package manager are Bun 1.4.0. Use `bun install`, `bun test`, and `bun x`.
- App code imports only `@kwivajs/*`. Base UI, Tailwind, React, Elysia, Eden, TanStack Query, Kysely, PGLite, Bun.SQL, evlog, Keyv, files-sdk, and MCP SDK imports stay in their owning packages.
- Every public app-facing construct ships a `defineX` factory and a `kwiva make:<construct>` generator. The const name is the identity and uses the required suffix.
- The `@kwivajs/*` dependency graph is strictly acyclic. `@kwivajs/core` has zero `@kwivajs/*` dependencies. No package depends on `@kwivajs/cli`.
- The model IR is frozen and additive-only. `MODEL_IR_VERSION` remains `1`.
- Configuration uses one `defineConfig` file per section under `src/config/`, with file name equal to the section key.
- Public barrel exports are additive-only. Existing symbols are never removed or renamed in additive work.
- New source files are at most 400 lines. New non-test functions are at most 80 lines. Baselines may only shrink.
- Every domain folder under `packages/*/src/` has an `index.ts`.
- Logging in framework runtime code goes through `@kwivajs/core`'s logger. Do not add ad-hoc `console.log`.
- Generated source contains no timestamps, absolute local paths, credentials, connection strings, or provider management calls.
- Studio never imports a provider SDK or management client. Provider build packages only inject generated app artifacts.
- `@kwivajs/studio` is in-built, opt-in, and embedded in an app when `src/config/studio.ts` enables it. Separately installed `@kwivajs/admin` and `@kwivajs/cms` consume its generated screens; Studio never manages Neon or Cloudflare projects, accounts, branches, domains, deployments, secrets, or billing.

---

## 0. Product boundary

Kwiva Studio is an in-built, opt-in route tree inside a Kwiva app. When `src/config/studio.ts` sets `enabled: true`, it is mounted at `/studio` by the same `defineApp` tree that serves public pages. It reads the app's models, policies, jobs, storage disks, search indexes, MCP tools, and settings. It uses the app's session and authorization.

Studio is not any of the following:

- A separately deployed admin application.
- The separately installed panel builder or CMS package.
- A Vercel-like project, deployment, domain, or environment dashboard.
- A Drizzle Studio-like provider database console for remote provider accounts.
- A visual page builder or drag-and-drop layout editor.
- An AI chat that edits source code.
- A provider management API client.

Studio is in-built and opt-in. Admin and CMS are separately installed packages built on top of it:

| Concern                                                                   | Owner                               | Document                      |
| ------------------------------------------------------------------------- | ----------------------------------- | ----------------------------- |
| In-built, opt-in embedded app operations UI                               | `@kwivajs/studio`                   | This plan                     |
| Curated back-office panel builder                                         | `@kwivajs/admin`                    | `docs/features/admin.md`      |
| Content authoring and delivery                                            | `@kwivajs/cms`                      | `docs/features/cms.md`        |
| CMS extension panels (commerce, forms, SEO, security, backups)            | `@kwivajs/cms-*`                    | `docs/features/cms.md`        |
| Hosted projects, deployments, domains, security, databases, observability | `@kwivajs/cloud`, `@kwivajs/deploy` | `docs/features/cloud.md`      |
| Prompt-to-app generation                                                  | `@kwivajs/ai`                       | `docs/features/ai-builder.md` |

When Admin and Studio are both enabled, an Admin resource may claim a model. The default conflict policy is `admin-wins-redirect-studio`: the `/studio/{model}` route redirects to the Admin resource so the app ships one CRUD implementation. See `docs/features/admin.md` section 0.1.

The word cloud in this plan means only the deployment target of the same app. When the app runs on Neon Functions or Cloudflare Workers, its embedded Studio ships with it.

## 1. Reading order

Read these documents in order before implementing a wave:

1. `archive/docs/framework/platform/04-studio.md` for the original generated-screen guarantees.
2. `archive/docs/framework/frontend/04-ui-library.md` for the original component and token intent.
3. `docs/framework/adr/ADR-0009-definex-surface-covenant.md` for factory and engine-seal rules.
4. `docs/framework/adr/ADR-0013-convention-based-assembly.md` for config file conventions.
5. `docs/framework/adr/ADR-0024-shared-boot-seam.md` for the dev and test boot seam.
6. `docs/integrations/neon.md` and `docs/integrations/cloudflare.md` for generated-manifest injection in deployed bundles.
7. `docs/features/admin.md` for Studio lowering and the Admin conflict policy if Admin is enabled.
8. `docs/features/cms.md` if CMS-generated Studio screens are in scope.
9. The wave in section 7 that is being implemented.

The archived docs are historical product sketches. Where they conflict with active ADRs, the active ADRs win. Section 3.5 lists the specific reconciliations.

## 2. Objective

Build a generated operations UI that satisfies six promises:

1. **Zero-code CRUD:** every included model gets list, detail, create, edit, delete, and trash screens from the frozen IR.
2. **No authorization bypass:** every render and action checks abilities on the server. UI hiding is cosmetic only.
3. **No drift:** model changes flow into Studio through codegen; overrides are explicit code, not duplicated IR.
4. **One app in every runtime:** the same Studio manifest and assets work under Bun dev, Neon Functions, and Cloudflare Workers.
5. **Brandable but replaceable:** apps can override tokens, navigation, fields, tables, actions, and whole screens.
6. **Embedded only:** no separately deployed Studio service and no provider management surface.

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

Neither `@kwivajs/studio` nor `@kwivajs/ui-kit` exists. M12 is deferred in `docs/phases/00-master-plan.md`.

### 3.2 Model IR and REST

`packages/core/src/model/` exports the frozen IR:

- `MODEL_IR_VERSION = 1`.
- 13 field kinds: `id`, `uuid`, `string`, `text`, `integer`, `bigint`, `float`, `boolean`, `date`, `time`, `dateTime`, `enum`, `json`.
- 9 relation kinds: the current `RelationKind` union in `packages/core/src/model/fields.ts`.
- `ModelOptions.softDelete` and `ModelOptions.audit`.
- `beforeRestore` and `beforeForceDelete` hooks.

`packages/data/src/rest/pagination.ts` currently supports only `page` and `perPage`, clamped to `perPage` 1 through 100. Studio needs an additive query contract, not a replacement REST API.

### 3.3 Shared boot seam

`packages/testing/src/boot/boot-app-root.ts` owns dev and test orchestration through `bootAppFromRoot(options)`. It loads config from `src/config`, applies auth, jobs, client, mail, and events sections, calls `assembleApp`, registers policies, builds pages and layouts, and creates the server without listening. It is the correct place to add an explicit generated `studioManifest` option.

### 3.4 Provider build seams

Both provider plans use `Bun.build({ files })` to inject generated source:

- Neon: `docs/integrations/neon.md` injects `src/.kwiva/generated-manifest.ts` into a Node 24 Functions bundle with conditions `kwiva-neon` and `env: 'disable'`.
- Cloudflare: `docs/integrations/cloudflare.md` injects the same kind of manifest into an ESM Worker with conditions `kwiva-cloudflare`, Static Assets, and `env: 'disable'`.

Studio must produce its generated modules once and let those builds inject the same text. There is no separate Studio backend in either provider.

### 3.5 Archive reconciliation

| Archived assumption                        | Active decision in this plan                                                                                            |
| ------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------- |
| `@kwivajs/react` builds Studio             | Use the active `@kwivajs/ui` package.                                                                                   |
| Config nested in `src/config/app.ts`       | Use `src/config/studio.ts` per ADR-0013.                                                                                |
| `defineStudioScreen('posts', ...)`         | Use model references such as `defineStudioScreen(Post, ...)`; the const name is the identity.                           |
| Guard string such as `admin-role`          | Use an ability checked with `can('studio.access')`; deny by default.                                                    |
| `asAdmin()` for tenant bypass              | Expose a named ability such as `studio.tenant.bypass`; call tenant admin mode only inside policies and audit every use. |
| Queue, schedule, users, and audit are v1.x | Put audit, queue, schedule, and health in V1; keep impersonation and server persistence in V1.x.                        |
| Addons screen                              | Defer addons until a module registry proposal lands. Do not invent a provider addon console.                            |
| Preact mode supported                      | Defer Preact to Later behind an SSR/hydration adapter ADR.                                                              |
| Base UI is generic                         | Pin the registry name and version in S0. Candidate is `@base-ui/react`.                                                 |

### 3.6 Gates

Current exact gate commands:

```bash
bun run typecheck
bun run test
bun run build
bun test test/functionality/ --path-ignore-patterns="archive"
bun run ci
```

`bun run ci` runs `bun run typecheck && bun run test && bun scripts/ci-validate.ts`. `ci-validate.ts` runs typecheck, unit tests, build, and the functionality suite.

Important gate facts:

- `engine-imports.test.ts` has no Base UI or Tailwind owner yet.
- `graph.test.ts` has `KNOWN_UNUSED` with exactly four entries and that list may only shrink.
- `barrel-surface.test.ts` snapshots exports per entry point and is additive-only.
- `size-budget.test.ts` uses 400 lines per file and 80 lines per function; the file baseline has zero exceptions.
- `folder-convention.test.ts` has an empty `missingIndex` baseline.

## 4. Target product

### 4.1 Product shape

- One SSR shell mounted at `/studio` with concrete generated child pages:

```text
/studio
/studio/{model}
/studio/{model}/new
/studio/{model}/:id
/studio/{model}/:id/edit
/studio/ops/{queue|schedule|users|sessions|tenants|audit|storage|search|mcp|settings|events|health}
```

- Generated-only screens from the model IR. Overrides are code, not a visual builder.
- A separate Studio client chunk loaded only for `/studio/**`, so public pages do not pay for DataTable, forms, or UI-kit code.
- No separate admin app. The same `defineApp` tree serves the app and Studio.
- The same manifest locally and in every deployment target. Dev generates it from disk; deployment builds inject the generated source into the app bundle.
- Ops screens expose only app-local state: the app's queues, schedules, users, sessions, tenants, audit rows, disks, indexes, tools, settings, events, and health checks. They never expose Neon or Cloudflare account state.

### 4.2 Feature tiers

| Tier  | Meaning                              | Examples                                                                                                                                                                                                |
| ----- | ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| V1    | Required for first release           | Shell, CRUD, filters, search, sort, pagination, policies, tenancy, soft delete, dashboard, audit, queue, schedule, settings, health, customization factories, and embedded parity on supported targets. |
| V1.x  | Same architecture, additive adapters | Users and sessions management, tenants, storage browser, search console, MCP catalog, events viewer, impersonation, saved views with server persistence.                                                |
| Later | Opt-in or dependent on future seams  | Preact mode, read-only raw SQL console for the app database, external i18n catalog sync, advanced row-level policy scoping, addon registry screen.                                                      |

Interpretation of include as much as possible: design the full inventory now, ship V1 and V1.x in contiguous waves, and leave Later features behind adapters so they do not distort V1.

### 4.3 Non-goals

- No Retool-style visual builder or runtime layout editor.
- No model-IR breaking changes and no `model-ir.json` replacement.
- No direct Elysia, Eden, TanStack Query, Kysely, PGLite, Bun.SQL, evlog, Keyv, files-sdk, `@modelcontextprotocol/server`, Base UI, or Tailwind imports outside their owner package.
- No Bun runtime imports in browser code or deployed server bundles.
- No runtime disk discovery in deployed bundles.
- No secrets, connection strings, provider tokens, or management credentials in generated manifests, config, or audit rows.
- No SQL console by default. If added later, it is read-only first, opt-in, scoped to the app database, and audited.
- No replacement for `kwiva db:browse`; that remains a dev-time data browser.
- No provider account, project, branch, domain, deployment, secret, or billing management.
- No provider management MCP tools in the app's `/mcp` surface.
- No AI generation UI. The AI builder consumes Studio output; Studio does not host the builder.

## 5. Architecture

### 5.1 Package graph

Add two packages and keep the graph acyclic. Arrows mean depends on.

```text
@kwivajs/studio → @kwivajs/ui-kit → @kwivajs/ui → @kwivajs/core
       │              │             │
       │              │             └→ @kwivajs/client → @kwivajs/core
       │              └→ @kwivajs/core
       ├→ @kwivajs/auth → @kwivajs/core
       ├→ @kwivajs/data → @kwivajs/core
       ├→ @kwivajs/http → @kwivajs/core
       ├→ @kwivajs/events → @kwivajs/core
       ├→ @kwivajs/jobs → @kwivajs/core
       ├→ @kwivajs/search → @kwivajs/core
       ├→ @kwivajs/storage → @kwivajs/core
       └→ @kwivajs/mcp → @kwivajs/core

@kwivajs/cli → @kwivajs/studio, @kwivajs/ui-kit, @kwivajs/testing
@kwivajs/testing → @kwivajs/studio
@kwivajs/neon/build → generated artifacts only
@kwivajs/cloudflare/build → generated artifacts only
```

| Package                 | Runtime dependencies                                                                                   | Notes                                                                                                                             |
| ----------------------- | ------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------- |
| `@kwivajs/ui-kit`       | `core`, `ui`, `client`, `auth`; peer `react` and `react-dom`; owns Base UI and Tailwind                | Must not depend on `data` or `studio`. Generic table and form props are declared locally and adapted by Studio.                   |
| `@kwivajs/studio`       | `core`, `ui`, `ui-kit`, `client`, `auth`, `data`, `http`, `events`, `jobs`, `search`, `storage`, `mcp` | Must not depend on `cli`, `testing`, or provider packages.                                                                        |
| `@kwivajs/testing`      | add `studio`                                                                                           | Uses `@kwivajs/studio/server` in the shared boot seam when a `studio` config section exists.                                      |
| `@kwivajs/cli`          | add `studio`, `ui-kit`                                                                                 | Owns `kwiva make:studio-*`, manifest and page generation, Studio asset build, and doctor checks.                                  |
| provider build packages | no Studio engine dependency                                                                            | `@kwivajs/neon/build` and `@kwivajs/cloudflare/build` call generated-manifest helpers and asset manifests emitted by CLI codegen. |

Adding Studio unit kinds to `@kwivajs/core` is additive and engine-free. They are opaque seams like `PageDefinition`, not imports of `@kwivajs/studio`.

### 5.2 Public subpaths

| Subpath                    | Runtime            | Exports                                                                                                              | Rule                                                                                                                    |
| -------------------------- | ------------------ | -------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| `@kwivajs/studio`          | Browser and SSR    | `defineStudioScreen`, `defineStudioAction`, `defineStudioWidget`, `StudioShell`, `CrudPage`, resource helpers, types | Browser-safe. No `node:*`, no `bun`, no DB, no secrets.                                                                 |
| `@kwivajs/studio/manifest` | Browser and server | `StudioManifest`, descriptor builders, merge and dedupe helpers, validation for generated source                     | Pure and deterministic. No React-only types in server-critical paths.                                                   |
| `@kwivajs/studio/server`   | Server only        | `createStudioController`, `registerStudioPages`, config validation, adapter interfaces, audit sink                   | May use `@kwivajs/http`, `@kwivajs/data`, auth, jobs, search, storage, mcp. No Bun-specific import and no provider SDK. |
| `@kwivajs/ui-kit`          | Browser and SSR    | Tokens, primitives, components, patterns                                                                             | Owns the approved Base UI and Tailwind engines.                                                                         |
| `@kwivajs/ui-kit/build`    | Build time         | CSS compile helper and asset descriptor used by CLI and provider builds                                              | Owns the Tailwind scanner and compiler. No Studio imports.                                                              |

Do not put server-only code in `@kwivajs/studio` or browser components in `@kwivajs/studio/server`. The barrel-surface gate snapshots all entry points.

### 5.3 File and artifact map

Create source files:

```text
packages/ui-kit/
  package.json
  tsconfig.json
  README.md
  src/index.ts
  src/tokens/index.ts
  src/primitives/index.ts
  src/components/index.ts
  src/patterns/index.ts
  src/build/index.ts

packages/studio/
  package.json
  tsconfig.json
  README.md
  src/index.ts
  src/manifest/index.ts
  src/server/index.ts
  src/screen/index.ts
  src/action/index.ts
  src/widget/index.ts
  src/shell/index.ts
  src/crud/index.ts
  src/config/index.ts
  src/server/audit/index.ts

packages/cli/src/codegen/
  studio-manifest.ts
  studio-pages.ts
  studio-assets.ts

packages/cli/src/make/
  registry.ts
  templates.ts
```

Generate deterministic app artifacts:

```text
src/.kwiva/types/studio.manifest.gen.ts
src/.kwiva/types/studio.server.gen.ts
src/.kwiva/types/studio-pages.gen.ts
src/.kwiva/types/studio.assets.gen.ts
src/.kwiva/entry.studio.tsx
src/.kwiva/dist/studio.js
src/.kwiva/dist/studio.css
```

Rules:

- Generated source contains no timestamp and no absolute local path in shipped output. Sorting and stable IDs make it diffable.
- `studio.manifest.gen.ts` is code, not JSON, because overrides may be imported references. Serializable descriptors stay data-only; functions stay static imports.
- Dev CLI writes real files. `@kwivajs/neon/build` and `@kwivajs/cloudflare/build` inject the exact same sources through `Bun.build({ files })`. A parity test compares emitted text.
- Manifest schema version starts at `1` and is additive-only, like the model IR.
- Unknown model fields are ignored by older Studio builds. Unknown manifest versions fail with an actionable error.

Manifest sketch:

```ts
export interface StudioManifest {
  readonly schemaVersion: 1;
  readonly route: string;
  readonly features: StudioFeatureFlags;
  readonly models: ReadonlyArray<StudioModelDescriptor>;
  readonly screens: ReadonlyArray<StudioScreenDescriptor>;
  readonly actions: ReadonlyArray<StudioActionDescriptor>;
  readonly widgets: ReadonlyArray<StudioWidgetDescriptor>;
  readonly navigation: ReadonlyArray<StudioNavDescriptor>;
  readonly assets: {
    readonly scripts: string[];
    readonly stylesheets: string[];
  };
}
```

`StudioModelDescriptor` derives from `ModelDefinition` and carries only:

```text
name, plural, label, group, icon, primaryKey, permission,
fields (name, kind, label, nullable, enumValues, description, hidden, visible,
readOnly, cellKind, formKind), relations, capabilities (list, create, update,
delete, restore, forceDelete, export, search, audit), softDelete, tenantField,
defaultView
```

It never carries a model instance, DB handle, closure, credential, or provider client.

### 5.4 Config section

`src/config/studio.ts` is a plain `defineConfig` section, not a factory, matching ADR-0013 and ADR-0009.

```ts
import { defineConfig } from "@kwivajs/core";

export default defineConfig({
  enabled: true,
  route: "/studio",
  guard: "studio.access",

  branding: { title: "Acme Ops", logo: "/brand.svg" },
  theme: { default: "system", allowSwitch: true },

  models: {
    include: "*",
    exclude: [],
    groupBy: "permission",
    labels: { post: "Article" },
    icons: { post: "document" },
  },

  features: {
    dashboard: true,
    globalSearch: true,
    commandPalette: true,
    audit: true,
    users: "auto",
    sessions: "auto",
    tenants: "auto",
    queue: true,
    schedule: true,
    storage: "auto",
    search: "auto",
    mcp: "auto",
    settings: "auto",
    events: false,
    health: true,
    impersonation: false,
  },

  audit: {
    enabled: true,
    table: "studio_audit_events",
    redact: ["password", "token", "secret"],
    retentionDays: 365,
  },

  tenancy: {
    scope: "auto",
    allowPlatformAdmin: true,
  },

  preferences: { store: "local" },
  assets: { stylesheet: "/assets/studio.css" },
});
```

Validation lives in `@kwivajs/studio/server` as `validateStudioConfig` and is called by the shared boot seam. `enabled: false` means no Studio pages, routes, assets, or client chunk are emitted. Config values must never contain secrets or provider credentials.

### 5.5 App-facing factories

All factories use convention-based naming. The const name is the identity and must end with the construct suffix. The first argument may be a model reference; that is not a string name argument.

```tsx
// src/app/studio/screens/posts-studio-screen.tsx
import { defineStudioScreen } from "@kwivajs/studio";
import { Post } from "../../models/post";

export const PostsStudioScreen = defineStudioScreen(Post, {
  navigation: { group: "Content", icon: "document", order: 10 },
  table: {
    columns: ["title", "status", "author", "publishedAt"],
    filters: ["status", "author"],
    search: ["title"],
    defaultSort: { field: "publishedAt", direction: "desc" },
  },
  fields: {
    title: { label: "Headline" },
    body: { hideInList: true, form: "markdown" },
  },
  actions: [PublishPostsStudioAction],
  detail: { panels: ["relations", "audit"] },
});
```

```ts
// src/app/studio/actions/publish-posts-studio-action.ts
import { defineStudioAction } from "@kwivajs/studio";

export const PublishPostsStudioAction = defineStudioAction({
  label: "Publish",
  ability: "posts.publish",
  scope: "row",
  confirm: { title: "Publish selected posts?" },
  run: async ({ client, selected, notify }) => {
    await Promise.all(selected.map((row) => client.posts.publish(row.id)));
    notify.success("Published");
  },
});
```

```tsx
// src/app/studio/widgets/failed-jobs-studio-widget.tsx
import { defineStudioWidget } from "@kwivajs/studio";

export const FailedJobsStudioWidget = defineStudioWidget({
  slot: "dashboard",
  ability: "studio.queue.view",
  load: async ({ studio }) => studio.queue.failed(),
  render: ({ data }) => <FailedJobsCard jobs={data} />,
});
```

Every factory has a `make:` target:

| Factory              | Suffix   | Folder                   | Generator                          |
| -------------------- | -------- | ------------------------ | ---------------------------------- |
| `defineStudioScreen` | `Screen` | `src/app/studio/screens` | `kwiva make:studio-screen <Model>` |
| `defineStudioAction` | `Action` | `src/app/studio/actions` | `kwiva make:studio-action <Name>`  |
| `defineStudioWidget` | `Widget` | `src/app/studio/widgets` | `kwiva make:studio-widget <Name>`  |

### 5.6 Discovery and routing

- Add three opaque `UnitKind`s to `packages/core/src/app/discover.ts`: `studioScreens`, `studioActions`, `studioWidgets`. Default folders are the three folders in section 5.5. Discovery stays flat like other non-page units.
- Add matching additive arrays and opaque interfaces to `packages/core/src/app/define-app.ts`. No `@kwivajs/studio` import in core.
- `packages/testing/src/boot/boot-app-root.ts` does the real wiring: validate `config.studio`, build `studioManifest` with an explicit option taking precedence over discovery, create the Studio controller through `@kwivajs/studio/server`, and add generated additive pages to the page controller.
- CLI build and dev emit concrete additive pages through `definePage(path, ...)`. Route matching does not depend on a new splat feature. Generate `/studio/{model}`, `/studio/{model}/new`, `/studio/{model}/:id`, and `/studio/{model}/:id/edit` per included model.
- Generate ops pages once from enabled features.
- Load a separate `entry.studio.tsx` for `/studio/**`. The asset manifest records both the base script and the Studio script and stylesheet.

### 5.7 Security model

1. **Shell guard:** every Studio page and API request calls `can(guard)` from `@kwivajs/auth`. `requireAuth` runs first. An absent ability denies access.
2. **Per-model abilities:** derived from `ModelOptions.permission` or the pluralized model name: `{segment}.view`, `.create`, `.update`, `.delete`, `.restore`, `.forceDelete`, `.export`, `.audit`, `.attach`, `.detach`.
3. **Action abilities:** `defineStudioAction.ability` is checked server-side. UI hiding is cosmetic only.
4. **Tenant scoping:** the server injects `filter.<tenantField>=currentTenant()` for models with `tenantField`. Client-supplied overrides for that field are ignored. Platform staff need `studio.tenant.bypass`, and every bypass is audited.
5. **Policy scoping:** list and detail requests run policy checks before rendering. Row-level filtering is applied in the query where a policy exposes a query scope. Otherwise V1 filters the returned page and reports `limited: true` in `meta`.
6. **Soft delete:** default lists exclude trashed rows. Trash view requires `.viewTrashed`, restore requires `.restore`, and purge requires `.forceDelete`.
7. **Audit:** create, update, delete, restore, purge, impersonate, tenant bypass, and sensitive action operations write an additive audit row. `hidden`, `guarded`, and configured `redact` fields are never stored in diffs.
8. **Impersonation:** opt-in, audited, short-lived, visibly bannered, and exits back to the original session. Never enabled by default in deployed apps.
9. **CSRF:** reuse existing session and cookie middleware. Studio adds no token in the bundle and no separate auth path.
10. **No raw data access:** Studio uses generated REST routes and the typed client. Server-only ops use adapter interfaces, never ad-hoc SQL outside `@kwivajs/data`.
11. **No provider access:** Studio never calls a Neon or Cloudflare management API and never reads provider credentials from env or config.

### 5.8 Data flow

```text
ModelDefinition (frozen IR)
  → CLI codegen in dev / deployment build codegen for the same app
  → studio.manifest.gen.ts + studio-pages.gen.ts
  → shared boot seam (@kwivajs/testing/boot)
  → Studio controller + additive pages
  → typed REST routes + @kwivajs/client hooks
  → ui-kit DataTable, Form, and patterns
  → policy, tenant, and audit middleware on every request
```

Studio is a client of the same REST surface as the app. S4 extends that REST surface additively. It does not create a parallel Studio API for CRUD.

### 5.9 Deployment-target parity

Parity means the embedded UI travels with the app. It does not mean Studio manages deployment targets.

- Dev writes generated modules to `src/.kwiva/`.
- `@kwivajs/neon/build` and `@kwivajs/cloudflare/build` inject the same generated source with `Bun.build({ files })`.
- Asset URLs come from the manifest, never from disk paths.
- Bundles contain no `bun` specifier, no `node:fs` in browser code, no source-tree path, and no connection string or secret literal.
- Non-durable adapters show a visible capability badge instead of pretending to be durable.
- A parity test compares dev-emitted manifest text with injected cloud source.
- Cold-start and size budgets include the Studio manifest and Studio chunk.

## 6. Maximal feature inventory

Every item below is in scope for at least one wave. Bracketed labels show the target tier and wave.

### 6.1 Shell and navigation

- [ ] `/studio` dashboard shell with sidebar, topbar, breadcrumbs, and user menu [V1/S2]
- [ ] Auto-generated nav tree from model groups and permissions [V1/S2]
- [ ] Custom nav group, icon, order, and label per screen [V1/S6]
- [ ] Branding: title, logo, favicon, and accent token override [V1/S2]
- [ ] Theme: system, light, and dark with token swap and no FOUC [V1/S2]
- [ ] Command palette with models, app-local ops screens, actions, and recent items [V1.x/S5]
- [ ] Global search across search-enabled app models through `@kwivajs/search` [V1.x/S5]
- [ ] Responsive layout: drawer sidebar and stacked cards on narrow screens [V1/S8]
- [ ] Skip links, focus management, ARIA live regions, and keyboard-only flows [V1/S8]
- [ ] i18n catalog with labels from model fields and Studio strings [V1.x/S8]
- [ ] Studio-only client chunk and stylesheet [V1/S2]

### 6.2 Generated CRUD

- [ ] List page for every included model [V1/S2]
- [ ] Detail page with field groups and relation previews [V1/S3]
- [ ] Create page with schema-derived form [V1/S2]
- [ ] Edit page with prefilled form [V1/S2]
- [ ] Delete with confirmation and soft delete where enabled [V1/S3]
- [ ] Typed columns for all 13 field kinds [V1/S3]
- [ ] Enum filters from `FieldDefinition.enumValues` [V1/S3]
- [ ] Relation filters and relation pickers [V1.x/S3]
- [ ] Full-text search where `ModelOptions.search` exists [V1/S3]
- [ ] Server-driven sort, page, and perPage [V1/S2]
- [ ] Saved views and column chooser with local store first [V1.x/S5]
- [ ] Row actions and bulk actions with policy gating [V1/S3]
- [ ] Inline edit for simple scalar fields [V1.x/S3]
- [ ] CSV and JSON export with caps and an audit entry [V1.x/S4]
- [ ] Empty, loading, error, forbidden, and not-found states [V1/S2]
- [ ] Optimistic mutations with query invalidation [V1/S2]
- [ ] Prefetch first page on SSR [V1.x/S2]

### 6.3 Forms by field kind

- [ ] `id` and `uuid`: read-only generated value [V1/S3]
- [ ] `string` and `text`: input, textarea, or markdown override [V1/S3]
- [ ] `integer`, `bigint`, and `float`: numeric input with min and max when available [V1/S3]
- [ ] `boolean`: switch or checkbox [V1/S3]
- [ ] `date`, `time`, and `dateTime`: native or approved picker with timezone label [V1/S3]
- [ ] `enum`: select or radio from `enumValues` [V1/S3]
- [ ] `json`: validated JSON editor [V1.x/S3]
- [ ] All nine relation kinds through relation panels and form controls [V1.x/S3]
- [ ] File and image fields through `@kwivajs/storage` and `useUpload` [V1.x/S5]
- [ ] Validation errors mapped through `useForm` fields shape [V1/S2]
- [ ] `fillable`, `guarded`, `hidden`, and `visible` respected in forms and serialization [V1/S3]

### 6.4 Soft delete, audit, tenancy

- [ ] Trash view with `withTrashed` and `onlyTrashed` [V1/S3]
- [ ] Restore and purge actions with abilities and confirmations [V1/S3]
- [ ] Additive `studio_audit_events` migration and model [V1/S3]
- [ ] Audit timeline on detail pages [V1/S3]
- [ ] Audit filters by actor, model, action, tenant, and date [V1/S3]
- [ ] Redaction of sensitive fields and audit retention pruning [V1/S3]
- [ ] Tenant context badge and tenant switcher when an app adapter exists [V1.x/S5]
- [ ] Platform-admin tenant bypass with audit and explicit banner [V1.x/S5]

### 6.5 Dashboard and app-local ops screens

This section was formerly titled Dashboard and ops screens. Every item here is scoped to the running app.

- [ ] Dashboard with model counts and recent app records [V1/S2]
- [ ] `defineStudioWidget` dashboard slots [V1/S6]
- [ ] Queue: app jobs with pending, running, failed, DLQ, retry, prune, and batch progress [V1/S5]
- [ ] Schedule: app tasks with next run, timezone, run-now, pause, and resume [V1/S5]
- [ ] Users: app users with list, search, create, update, ban, unban, and role or ability view [V1.x/S5]
- [ ] Sessions: app sessions with force sign-out and device or IP metadata [V1.x/S5]
- [ ] Impersonation: app users with start, stop, audit, gate, and banner [V1.x/S5]
- [ ] Tenants: app tenants with owner, plan, switch, and scope status [V1.x/S5]
- [ ] Audit: app audit history with replayable filter links [V1/S5]
- [ ] Storage: app-configured disks, prefixes, upload, download, delete, and usage summary [V1.x/S5]
- [ ] Search: app indexes, query playground, and reindex trigger [V1.x/S5]
- [ ] MCP: app-registered tools, schemas, read-only state, and safe invoke console [V1.x/S5]
- [ ] Settings: model-backed app settings and read-only env-overlay indicators [V1/S5]
- [ ] Events: recent app domain and job events through a ring buffer or adapter [V1.x/S5]
- [ ] Health: read-only diagnostics of the running app config, dialect, migrations, manifest, routes, and assets [V1/S5]
- [ ] Feature availability badges when an app adapter is absent or non-durable [V1/S5]

Explicit exclusions: no provider branch selector, provider project selector, Cloudflare domain editor, Neon project settings, provider billing, provider secrets, and provider management MCP tools.

### 6.6 Customization

- [ ] Partial field overrides: label, hidden, read-only, cell renderer, form renderer, and help text [V1/S6]
- [ ] Partial table overrides: columns, filters, search fields, and default sort [V1/S6]
- [ ] Fully custom screen through `CrudPage` patterns [V1/S6]
- [ ] Custom row, bulk, and global actions with abilities [V1/S6]
- [ ] Custom dashboard widgets [V1/S6]
- [ ] Custom navigation groups, icons, and order [V1/S6]
- [ ] Override merge order: generated base, app overrides, runtime feature flags [V1/S6]
- [ ] Deterministic conflict errors for duplicate model, screen, and action identities [V1/S6]

### 6.7 Deployment-target parity for the embedded app

- [ ] Bun dev generates manifest and pages from disk and serves the Studio chunk [V1/S2]
- [ ] Neon Functions build injects Studio manifest and assets through `Bun.build({ files })` [V1/S7]
- [ ] Cloudflare Workers build injects Studio manifest and assets through `Bun.build({ files })` [V1/S7]
- [ ] Asset URLs come from the manifest, not disk paths [V1/S7]
- [ ] No `bun` specifier, runtime disk scan, source-tree path, or secret in Studio bundles [V1/S7]
- [ ] Non-durable app adapters degrade with visible status [V1/S7]
- [ ] Parity test: dev-emitted manifest text equals injected cloud source [V1/S7]
- [ ] Cold-start budget check includes Studio pages and manifest size [V1/S7]

### 6.8 Later and opt-in

- [ ] Preact mode once the React-specific SSR and hydration seam has an adapter [Later/S8]
- [ ] Read-only raw SQL console behind `studio.sql.enabled`, audited and scoped to the app database [Later]
- [ ] Server-side saved views and per-user preferences [Later]
- [ ] External i18n catalog sync [Later]
- [ ] Advanced row-level policy query scoping for paginated totals [Later]
- [ ] Workflow and approval designer for app workflows [Later]
- [ ] Addon registry screen after a module registry ADR lands [Later]

## 7. Wave plan

Each wave ends with a green local gate, a small changeset, and no provider-management surface. Commit after each listed commit point.

### S0 — Confirm decisions and spikes

**Files:** no runtime source changes. Update this plan and `docs/framework/adr/` only after decisions are recorded.

**Consumes:** archived Studio and UI-library sketches, ADR-0009, ADR-0013, ADR-0024, provider plan ADR reservations.

**Produces:** written decisions that unblock S1.

- [ ] **Step 1: Confirm the in-built, opt-in embedded-only boundary.** Record that Studio is an opt-in app route, that Admin and CMS are separately installed consumers, and that provider management belongs in Kwiva Cloud.
- [ ] **Step 2: Confirm package names and subpaths.** Use `@kwivajs/ui-kit@0.0.1` with `.` and `/build`; use `@kwivajs/studio@0.0.1` with `.`, `/manifest`, and `/server`.
- [ ] **Step 3: Pin the Base UI package and version.** Candidate is `@base-ui/react`. Add the exact package and version to `ENGINE_OWNERS` in S1.
- [ ] **Step 4: Pin the Tailwind integration.** Use Tailwind v4 with the approved compiler and record how Bun consumes `studio.css`.
- [ ] **Step 5: Use the resolved ADR numbering.** ADR-0025 is the numbering
      registry; Studio owns ADR-0066 through ADR-0073. Use a number from that
      block and never hard-code it in implementation code.
- [ ] **Step 6: Confirm the guard contract.** Use `can('studio.access')` through `@kwivajs/auth`. Do not accept a raw role string.
- [ ] **Step 7: Record verification order.** Implement Studio locally first, then verify the same bundle on Neon Functions and Cloudflare Workers. This is a verification order, not a product topology decision.
- [ ] **Step 8: Record Preact as Later.** Keep components free of avoidable React-only APIs, but do not block V1.
- [ ] **Step 9: Commit the decision record.**

```bash
git add docs/features/studio.md docs/framework/adr
git commit -m "docs(studio): confirm embedded scope and implementation decisions"
```

**Gate:** decisions are recorded and no open question blocks S1.

### S1 — Build the `@kwivajs/ui-kit` foundation

**Files:**

- Create: `packages/ui-kit/package.json`, `tsconfig.json`, `README.md`.
- Create: `packages/ui-kit/src/{index,tokens/index,primitives/index,components/index,patterns/index,build/index}.ts`.
- Modify: `test/functionality/engine-imports.test.ts`.
- Modify: `docs/framework/06-package-map.md`, `docs/framework/07-feature-catalog.md`.

**Interfaces:**

- Consumes: approved Base UI and Tailwind package names from S0.
- Produces: `tokens`, `primitives`, `components`, `patterns`, and `@kwivajs/ui-kit/build` asset descriptor used by S2 and S7.

- [ ] **Step 1: Scaffold the package** with all domain folders and an `index.ts` in each folder.
- [ ] **Step 2: Add CSS variables** for color, radius, spacing, typography, shadow, and z-index, with light, dark, and system theme contracts.
- [ ] **Step 3: Wrap Base UI primitives** behind stable exports: `Dialog`, `Popover`, `Select`, `Tabs`, `Toast`, `Tooltip`, `Menu`, `Checkbox`, `Switch`, `DatePicker`.
- [ ] **Step 4: Add `DataTable`** with typed columns, filters, sort, pagination, selection, row actions, bulk actions, empty state, loading state, density, and responsive card fallback.
- [ ] **Step 5: Add form components** `Form`, `Form.Text`, `Form.Select`, `Form.Date`, `Form.Boolean`, `Form.Json`, and `Form.Relation` with field errors and submit state.
- [ ] **Step 6: Add shell components** `Sidebar`, `Topbar`, `Breadcrumbs`, `CommandPalette`, `EmptyState`, `Avatar`, `Badge`, `ErrorState`, and `ToastRegion`.
- [ ] **Step 7: Add patterns** `CrudPage`, `SettingsPage`, `DashboardGrid`, and `ShellLayout`.
- [ ] **Step 8: Add `@kwivajs/ui-kit/build`** with a CSS compile helper and asset descriptor. Do not import Studio.
- [ ] **Step 9: Seal engines** by adding the approved Base UI package and `tailwindcss` to `ENGINE_OWNERS` for `packages/ui-kit`, and add ui-kit to `react` and `react-dom` owners.
- [ ] **Step 10: Write component tests** for token contract, wrapper keyboard behavior, DataTable sorting and selection, Form error mapping, and CSS build snapshot.
- [ ] **Step 11: Run gates.**

```bash
bun test packages/ui-kit
bun run typecheck
bun test test/functionality/ --path-ignore-patterns="archive"
bun run ci
```

Expected: all commands pass. No barrel symbol is removed. No new file exceeds 400 lines and no new function exceeds 80 lines.

- [ ] **Step 12: Add the changeset.**

```bash
git add packages/ui-kit test/functionality/engine-imports.test.ts docs/framework .changeset
git commit -m "feat(ui-kit): add token and component foundation"
```

**DoD:** UI kit has no Studio dependency, the bundle owner map is green, and the CSS build produces a stable asset descriptor.

### S2 — Build the Studio skeleton and one-model CRUD

**Files:**

- Create: `packages/studio/package.json`, `tsconfig.json`, `README.md`, entry points, and domain folders from section 5.3.
- Create: `packages/cli/src/codegen/studio-manifest.ts`, `studio-pages.ts`, `studio-assets.ts`.
- Modify: `packages/core/src/app/discover.ts`, `define-app.ts`.
- Modify: `packages/testing/src/boot/boot-app-root.ts`.
- Modify: `packages/cli/src/server/build.ts`, `server/dev.ts`.
- Modify: `docs/framework/project-structure.md`.

**Interfaces:**

- Consumes: `@kwivajs/ui-kit` patterns, `@kwivajs/client` hooks, frozen model IR, shared boot seam.
- Produces: `StudioManifest` schema version 1, `studioManifest` boot option, generated page paths, and the first embedded CRUD round-trip.

- [ ] **Step 1: Scaffold `packages/studio`** with browser, manifest, and server entry points and all domain folders from section 5.3.
- [ ] **Step 2: Implement manifest types and builders:** `deriveModelDescriptor`, `mergeManifest`, `validateManifest`, and stable descriptor sort.
- [ ] **Step 3: Implement `validateStudioConfig`** in `src/config/studio-config.ts` and export it from `@kwivajs/studio/server`.
- [ ] **Step 4: Add opaque core seams** for three Studio unit kinds and default folders. Do not import Studio in core.
- [ ] **Step 5: Add the three factories** with suffix validation and frozen return values.
- [ ] **Step 6: Add CLI codegen** that derives descriptors, merges overrides, emits deterministic modules, emits additive pages, emits `entry.studio.tsx`, and records asset entries.
- [ ] **Step 7: Wire client build and dev serving** so the Studio chunk is emitted only when Studio is enabled.
- [ ] **Step 8: Extend `bootAppFromRoot`** with `studioManifest`, validate config, mount the controller, and register generated pages. Keep `enabled: false` a true no-op.
- [ ] **Step 9: Add `createStudioController`** with shell guard and health route.
- [ ] **Step 10: Implement `StudioShell` and `CrudPage`** for one fixture model using `useList`, `useResource`, `useForm`, and `useMutation`.
- [ ] **Step 11: Write tests** for suffix validation, config validation, descriptor derivation from one model, generated page paths, boot with and without Studio, shell guard, one-model E2E create/list/edit/delete, and client chunk isolation.
- [ ] **Step 12: Run gates.**

```bash
bun test packages/studio packages/cli packages/testing
bun run typecheck
bun run ci
```

Expected: a fixture app boots with `kwiva dev`, serves `/studio`, and completes one CRUD round-trip.

- [ ] **Step 13: Add changesets** for core, cli, testing, studio, and ui-kit as additive minors or new packages at `0.0.1`.

```bash
git add packages/studio packages/core packages/cli packages/testing docs/framework .changeset
git commit -m "feat(studio): add embedded shell and one-model CRUD"
```

**DoD:** local Studio boots, is gated, and does not leak into public pages.

### S3 — Add full CRUD, policies, tenancy, soft delete, and audit

**Files:**

- Modify: `packages/studio/src/crud/`, `packages/studio/src/server/audit/`.
- Create: audit migration template under `packages/cli/src/codegen/` or `packages/studio/src/server/audit/`.
- Modify: fixture app under `examples/` for E2E coverage.

**Interfaces:**

- Consumes: full field and relation IR, auth abilities, tenant context, soft-delete hooks.
- Produces: complete generated CRUD guarantees and audit sink.

- [ ] **Step 1: Map every `FieldKind`** to a cell and form renderer. Fail closed with a visible unsupported-field state rather than crashing.
- [ ] **Step 2: Implement relation panels and controls** for all nine relation kinds. Start with `belongsTo`, `hasMany`, and `manyToMany`; gate through and morph variants behind adapter checks.
- [ ] **Step 3: Add enum filters, search, sort, pagination, and default views** to the generated list page.
- [ ] **Step 4: Add row, bulk, and global action registries** with server-side ability enforcement.
- [ ] **Step 5: Inject tenant filters** from `currentTenant()` and `tenantField`. Ignore client-supplied tenant overrides.
- [ ] **Step 6: Add trash view, restore, and purge** using existing `beforeRestore` and `beforeForceDelete` hook vocabulary and `ModelOptions.softDelete`.
- [ ] **Step 7: Add the additive audit table, model, and migration** with `kwiva studio:install` or generator-assisted migration.
- [ ] **Step 8: Add the audit sink** to create, update, delete, restore, purge, impersonation, tenant bypass, and sensitive actions. Redact `hidden`, `guarded`, and configured fields.
- [ ] **Step 9: Add audit timeline and standalone audit filters.**
- [ ] **Step 10: Write policy-binding tests** for every ability in section 5.7.
- [ ] **Step 11: Write field matrix, relation matrix, tenant leak, soft-delete lifecycle, audit redaction, bulk denial, and migration idempotence tests.**
- [ ] **Step 12: Run gates and commit.**

```bash
bun test packages/studio packages/data
bun run ci
git add packages/studio packages/cli examples .changeset
git commit -m "feat(studio): enforce policies tenancy soft delete and audit"
```

**DoD:** no CRUD action bypasses a policy or tenant scope, and audit rows exist for sensitive operations.

### S4 — Add the additive REST query contract

**Files:**

- Modify: `packages/data/src/rest/pagination.ts`, `rest-routes.ts`, and related REST modules.
- Modify: `packages/cli/src/codegen/route-tree.ts`.
- Modify: REST and data docs.

**Interfaces:**

- Consumes: existing `parsePagination`, generated list routes, model IR field allowlist.
- Produces: `parseRestQuery` and additive query params used by Studio tables.

- [ ] **Step 1: Add `parseRestQuery` around `parsePagination`** supporting `filter.<field>`, `sort`, `q`, `withTrashed`, `onlyTrashed`, and `meta=1`.
- [ ] **Step 2: Define repeated filter values as OR** and different fields as AND.
- [ ] **Step 3: Preserve clamps:** page at least 1, perPage 1 through 100, and sort allowlist from IR fields.
- [ ] **Step 4: Add scope hooks** so the server injects tenant and policy constraints before pagination. Replace client tenant fields rather than merging them.
- [ ] **Step 5: Keep the default list response an array.** Return an envelope only when `meta=1` is requested.
- [ ] **Step 6: Add CSV and JSON export** with caps, field allowlist, and an audit entry.
- [ ] **Step 7: Update typed client and route-tree codegen** so Studio gets typed query arguments.
- [ ] **Step 8: Write tests** for unchanged pagination, filter combinations, invalid sort rejection, search integration, trashed modes, meta shape, scope injection, and export caps.
- [ ] **Step 9: Run gates and commit.**

```bash
bun test packages/data packages/client
bun run ci
git add packages/data packages/client packages/cli docs/framework .changeset
git commit -m "feat(data): add additive REST query contract for Studio"
```

**DoD:** existing REST tests are unchanged and Studio lists use the shared query contract.

### S5 — Add app-local ops screens and adapters

**Files:**

- Modify: `packages/studio/src/server/`.
- Create adapter modules under `packages/studio/src/server/adapters/`.
- Modify: `packages/cli/src/server/dev.ts` for `kwiva studio:doctor` wiring.

**Interfaces:**

- Consumes: `@kwivajs/jobs`, `@kwivajs/search`, `@kwivajs/storage`, `@kwivajs/mcp`, `@kwivajs/auth`.
- Produces: adapter interfaces and concrete app-local screens.

- [ ] **Step 1: Define adapter interfaces:** `StudioUsersAdapter`, `StudioSessionsAdapter`, `StudioTenantsAdapter`, `StudioQueueAdapter`, `StudioScheduleAdapter`, `StudioStorageAdapter`, `StudioSearchAdapter`, `StudioMcpAdapter`, `StudioSettingsAdapter`, `StudioEventsAdapter`, `StudioHealthAdapter`, and `StudioPreferenceStore`.
- [ ] **Step 2: Provide default adapters** from jobs, search, storage, mcp, and auth where possible.
- [ ] **Step 3: Mark absent or non-durable adapters** with visible capability badges. Never show a control that cannot work.
- [ ] **Step 4: Build dashboard and widgets** and wire the command palette and global search.
- [ ] **Step 5: Build queue and schedule screens** with retry, prune, run-now, pause, and resume.
- [ ] **Step 6: Build users, sessions, impersonation, and tenants screens** behind abilities and config.
- [ ] **Step 7: Build audit, settings, storage, search, MCP, events, and health screens.**
- [ ] **Step 8: Add `kwiva studio:doctor`** as a local CLI check of app config and adapters. Do not call remote provider APIs.
- [ ] **Step 9: Write adapter contract tests**, capability badge rendering tests, fake queue retry tests, fake schedule run-now tests, fake disk upload and download tests, fake search playground tests, read-only MCP catalog tests, impersonation audit tests, and tenant bypass audit tests.
- [ ] **Step 10: Run gates and commit.**

```bash
bun test packages/studio
bun run ci
git add packages/studio packages/cli .changeset
git commit -m "feat(studio): add app-local ops screens and adapters"
```

**DoD:** every enabled feature works through an app adapter or is visibly unavailable. No adapter imports a sealed engine outside its owner package.

### S6 — Add customization, generators, and examples

**Files:**

- Modify: `packages/studio/src/manifest/`.
- Modify: `packages/cli/src/make/registry.ts`, `templates.ts`.
- Create: example Studio config and overrides under `examples/`.
- Create: `docs/framework/studio.md` and `docs/framework/ui-kit.md`.

**Interfaces:**

- Consumes: override points from S2 and S3.
- Produces: three app-facing constructs with `make:` generators and a documented example.

- [ ] **Step 1: Finalize override merge order** and duplicate identity errors.
- [ ] **Step 2: Implement partial screen overrides** and full `CrudPage` replacement.
- [ ] **Step 3: Add action, widget, and navigation registration.**
- [ ] **Step 4: Add three `make:` kinds** using the existing `planConstruct` and `writeConstruct` flow. Do not overwrite existing files.
- [ ] **Step 5: Add example app config and Studio overrides.**
- [ ] **Step 6: Document enablement, config, CRUD, overrides, ops screens, security, and deployment-target behavior.**
- [ ] **Step 7: Write generator output snapshots**, suffix validation, override merge, example boot, and ability-gated action tests.
- [ ] **Step 8: Run gates and commit.**

```bash
bun test packages/cli packages/studio
bun run ci
git add packages/cli packages/studio examples docs/framework .changeset
git commit -m "feat(studio): add customization generators and examples"
```

**DoD:** every app-facing Studio construct has a factory and a `make:` generator.

### S7 — Add embedded Studio parity across deployment targets

**Files:**

- Modify: `packages/cli/src/server/build.ts`.
- Modify: provider build modules described in `docs/integrations/neon.md` and `docs/integrations/cloudflare.md`.
- Modify: `packages/testing/src/boot/boot-app-root.ts`.
- Create: parity fixtures and bundle scans under `test/functionality/` or provider test folders.

**Interfaces:**

- Consumes: generated Studio modules from S2 and UI-kit build output from S1.
- Produces: identical embedded `/studio` behavior in local, Neon, and Cloudflare test bundles.

- [ ] **Step 1: Add `buildStudioManifest()` and `buildStudioAssets()`** consumed by CLI and provider build packages.
- [ ] **Step 2: Inject all generated Studio modules** through `Bun.build({ files })` in every deployment target build.
- [ ] **Step 3: Extend the shared boot seam** with an explicit generated manifest option. Dev and deployment builds both pass it, so neither path rescans disk at runtime.
- [ ] **Step 4: Add asset manifest entries** for `studio.js` and `studio.css` in local, Functions, and Workers builds.
- [ ] **Step 5: Add bundle gates** rejecting `bun` specifiers, `node:fs` in the browser chunk, source-tree paths, connection strings, and secret literals.
- [ ] **Step 6: Add startup and size checks** for manifest size, Studio chunk size, Workers 64 MiB limit, Workers 1-second startup budget, and Functions cold-start budget.
- [ ] **Step 7: Add provider parity fixtures** and a text-equality test for injected modules.
- [ ] **Step 8: Document provider-specific limitations** such as memory queue, local disk, and preview behavior without presenting them as Studio features.
- [ ] **Step 9: Run local smoke, Functions artifact smoke, and Worker smoke tests.**
- [ ] **Step 10: Run gates and commit.**

```bash
bun run ci
bun test test/functionality/ --path-ignore-patterns="archive"
git add packages/cli packages/testing test docs/integrations .changeset
git commit -m "feat(studio): add deployment-target parity for embedded UI"
```

**DoD:** `/studio` and one CRUD round-trip pass in local, Neon, and Cloudflare test deployments of the same app. No artifact violates provider or Studio gates.

### S8 — Polish accessibility, performance, and release

**Files:**

- Modify: Studio and UI-kit components.
- Modify: docs listed in section 9.
- Modify: changesets and ADR index.

**Interfaces:**

- Consumes: all previous waves.
- Produces: WCAG 2.2 AA behavior, performance budgets, and release documentation.

- [ ] **Step 1: Run keyboard-only and screen-reader checks** for shell, DataTable, forms, dialogs, menus, and command palette.
- [ ] **Step 2: Add skip links, focus management, ARIA live regions, and visible focus tokens.**
- [ ] **Step 3: Add responsive E2E coverage** for narrow-screen drawer sidebar and stacked cards.
- [ ] **Step 4: Extract i18n keys** for Studio strings and model-derived labels.
- [ ] **Step 5: Measure Studio chunk size and cold-start impact.** Keep budgets from S7 green.
- [ ] **Step 6: Record the Preact spike as Later** with the blocking SSR and hydration decisions.
- [ ] **Step 7: Update package map, feature catalog, project structure, provider docs, phase plan, and ADR index.**
- [ ] **Step 8: Review changesets.** New packages at `0.0.1`; additive minors elsewhere; no breaking changes.
- [ ] **Step 9: Run the full gate and commit.**

```bash
bun run ci
bun test test/functionality/ --path-ignore-patterns="archive"
git add packages docs .changeset
git commit -m "chore(studio): polish accessibility performance and release docs"
```

**DoD:** WCAG and performance checks pass, docs are consistent, and all changesets are reviewed.

## 8. Verification matrix

Run these after every wave and before any merge.

| Level           | Command or check                                                | What it proves                                                             |
| --------------- | --------------------------------------------------------------- | -------------------------------------------------------------------------- |
| Typecheck       | `bun run typecheck`                                             | Strict TS, `noUncheckedIndexedAccess`, and `verbatimModuleSyntax`.         |
| Unit            | `bun test packages/ui-kit packages/studio packages/data`        | Pure contracts, factories, parsers, adapters, and components.              |
| App tests       | `bun run test`                                                  | Workspace package tests.                                                   |
| Functionality   | `bun test test/functionality/ --path-ignore-patterns="archive"` | Engine seals, graph, barrel surface, size budgets, and folder conventions. |
| Full CI         | `bun run ci`                                                    | Typecheck, tests, build, and functionality suite.                          |
| E2E local       | Playwright against a `kwiva dev` fixture                        | Real CRUD and shell flows.                                                 |
| Embedded parity | Functions and Worker smoke fixtures                             | The same app serves its embedded `/studio` from injected generated source. |

Gate updates expected in S1 through S7:

| Gate                        | Required change                                                                                                                                                                 |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `engine-imports.test.ts`    | Add the approved Base UI package and `tailwindcss` as `packages/ui-kit` owners. Add ui-kit and studio to React owners. Never add a provider SDK or raw engine import to Studio. |
| `graph.test.ts`             | No cycles, core stays zero-`@kwivajs/*`, no unused runtime deps, and `KNOWN_UNUSED` only shrinks.                                                                               |
| `barrel-surface.test.ts`    | New subpaths add symbols. Existing symbols are never removed or renamed.                                                                                                        |
| `size-budget.test.ts`       | New files at most 400 lines and new functions at most 80 lines. Baseline only shrinks.                                                                                          |
| `folder-convention.test.ts` | Every new domain folder under `packages/{ui-kit,studio}/src/` has an `index.ts`. No baseline entries.                                                                           |

## 9. Documentation and release updates

Required doc edits across the waves:

- `docs/framework/06-package-map.md`: add `@kwivajs/ui-kit` and `@kwivajs/studio`, public surfaces, subpaths, and dependency edges.
- `docs/framework/07-feature-catalog.md`: add the three Studio factories, generators, folders, and suffixes.
- `docs/framework/project-structure.md`: add Studio folders and generated artifacts.
- `docs/framework/studio.md`: usage guide for enablement, config, CRUD, overrides, ops screens, security, and deployment-target behavior.
- `docs/framework/ui-kit.md`: tokens, components, patterns, theming, accessibility, and i18n.
- `docs/integrations/neon.md` and `docs/integrations/cloudflare.md`: add build-time asset and manifest notes for the embedded app UI only.
- `docs/phases/00-master-plan.md`: mark M12 active or complete as waves land.
- `docs/r1-r2-r3.md`: add Studio entries to the applicable release checklist without rewriting historical R0 through R3 status.
- `docs/features/admin.md` and `docs/features/cms.md`: keep Studio as the in-built, opt-in screen engine underneath the separately installed packages and CMS extension family panels.
- `docs/features/cloud.md` and `docs/features/ai-builder.md`: cross-link the boundary section. Do not move Studio product scope into those files.
- Changesets: new packages at `0.0.1`, additive minors for existing packages whose surface or boot seam changes, and no breaking changes.

## 10. ADRs to add

Allocate these from ADR-0066 through ADR-0073 in the ADR-0025 registry. The
numbers below are placeholders for planning only.

| ADR                 | Decision                                                                                                                      |
| ------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| Studio ADR 1        | `@kwivajs/ui-kit` owns the approved Base UI and Tailwind engines; token-only cross-package contract.                          |
| Studio ADR 2        | `@kwivajs/studio` package with `.`, `/manifest`, and `/server`; generated UI with code-level overrides and no visual builder. |
| Studio ADR 3        | Studio is embedded app UI only. It has no provider account, project, deployment, domain, secret, or billing surface.          |
| Studio ADR 4        | Generated Studio manifest, pages, and assets; dev writes files, deployment builds inject them through `Bun.build({ files })`. |
| Studio ADR 5        | Studio security: ability guard, per-model abilities, tenant injection, soft delete, additive audit, and opt-in impersonation. |
| Studio ADR 6        | Additive REST query contract: `filter.*`, `sort`, `q`, trash parameters, and optional `meta=1`; array response stays default. |
| Studio ADR 7        | Embedded Studio parity across Bun, Neon Functions, and Cloudflare Workers for the same app bundle.                            |
| Studio ADR 8, Later | Preact mode and the SSR and hydration adapter seam.                                                                           |

## 11. Risks and mitigations

| Risk                                                                   | Mitigation                                                                                                             |
| ---------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| Package cycle such as `studio → testing → studio` or `ui-kit → studio` | Keep ui-kit Studio-agnostic; studio never depends on cli, testing, or providers; run the graph gate every wave.        |
| Engine seal broken by Base UI or Tailwind                              | Single owner `packages/ui-kit`; CLI and provider builds call `@kwivajs/ui-kit/build`; update the engine gate in S1.    |
| Manifest drift between dev and deployment builds                       | One builder, deterministic output, parity text-equality test, and identical injected source.                           |
| Cold start or Worker size exceeded                                     | Keep the Studio chunk separate, manifest data-only, no runtime discovery, and enforce size and startup gates in S7.    |
| Policy bypass through Studio                                           | Server-side authorization on every route; UI hiding is cosmetic; deny-by-default tests.                                |
| Tenant data leak                                                       | Server-injected tenant filter, client override ignored, bypass ability, audit, and banner.                             |
| Audit stores secrets                                                   | Redact `hidden`, `guarded`, and configured fields; audit sink tests; retention pruning.                                |
| File or function budget violations                                     | Split codegen renderers, adapters, and components by domain; baselines only shrink.                                    |
| Barrel snapshot churn                                                  | Add exports only and introduce subpaths deliberately. Review snapshot diffs.                                           |
| Impersonation abuse                                                    | Off by default, short-lived, audited, visible banner, explicit exit path.                                              |
| Non-durable app adapters in deployment                                 | Capability badges and provider docs; never present a memory queue as durable.                                          |
| Override conflicts                                                     | Deterministic merge order and duplicate-identity errors in S6.                                                         |
| Scope creep into provider management                                   | Embedded-only non-goal, no provider SDK dependency, no credentials in config or manifests, and gate review every wave. |
| Preact pressure                                                        | Record as Later and avoid avoidable React-only APIs without blocking V1.                                               |

## 12. Open decisions

Recommended defaults are reflected in this plan. Confirm them in S0 before implementation.

1. Embedded-only scope boundary is confirmed and provider management stays in Kwiva Cloud.
2. Deployment-target verification order is Neon first, then Cloudflare. This does not define a product topology.
3. UI kit scope is the full approved Base UI and Tailwind set. The lean React and CSS alternative is rejected.
4. Audit is in V1. Impersonation is V1.x and disabled by default.
5. Shell shape is one `/studio` shell with generated concrete pages. A separate admin app is rejected.
6. ADR numbering comes from the Studio block in the ADR-0025 registry.
7. Base UI package and version are confirmed and pinned in S0.
8. Preference persistence uses local storage in V1 and a server adapter later.
9. Raw SQL console, Preact, server-saved views, external i18n sync, advanced row-level scoping, and addon screens are Later and opt-in.

These decisions block S1 implementation until recorded in ADRs.

## 13. Final definition of done

Studio is complete when all of the following hold:

1. A fresh app with `studio.enabled: true` boots under `kwiva dev` and serves all generated CRUD and enabled app-local ops screens.
2. The same app serves its embedded `/studio` on Neon Functions and Cloudflare Workers from injected generated manifests, with no runtime disk discovery.
3. Every model screen derives from the frozen IR. Overrides are code-level and generated artifacts are deterministic.
4. Every action is policy-, tenant-, and soft-delete-aware on the server. Sensitive actions are audited.
5. No Studio feature manages provider accounts, projects, branches, domains, deployments, secrets, or billing, and no provider management SDK is imported.
6. `@kwivajs/ui-kit` owns the approved Base UI and Tailwind engines and exposes tokens, primitives, components, patterns, accessibility behavior, i18n labels, and the build seam.
7. Every app-facing Studio construct has a `defineX` factory and a `make:` generator.
8. Package map, feature catalog, project structure, ADR index, provider docs, phase plan, examples, and changesets are updated.
9. `bun run ci` and `bun test test/functionality/ --path-ignore-patterns="archive"` pass.
10. Local E2E and both deployment-target smoke tests pass for the same app.

## 14. Verification register

Confirm these facts during S0 and update this plan when they are resolved:

- Exact Base UI registry package and version. Candidate is `@base-ui/react`.
- Exact Tailwind compiler integration consumed by Bun builds.
- Next free ADR block after provider and module reservations.
- Whether the approved Base UI package requires additional `ENGINE_OWNERS` entries beyond one owner.
- Whether Neon and Cloudflare test deployments are available for S7 smoke tests at the time of implementation.
- Whether the example app used for E2E has enough models and relations to cover the field and relation matrices.
