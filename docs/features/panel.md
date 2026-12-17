# Kwiva Panel Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build `@kwivajs/panel` as the single, fully-featured back-office package for Kwiva apps — a FilamentPHP / Laravel Nova style panel that combines generated CRUD with curated resources, multiple data views, dashboards, analytics, actions, imports/exports, collaboration, search, commands, notifications, and app-local operations screens. One package, one manifest, one route tree.

**Architecture:** `@kwivajs/ui-kit` owns the shadcn-derived Base UI component source, Tailwind v4 tokens, visual primitives, motion and every UI engine; `@kwivajs/panel` owns composition only. Panel descriptors are declared with `definePanel*` factories in default folders, compiled by the CLI into a deterministic, data-only `PanelManifest`, and lowered through one shared pipeline into generated pages. Generated, curated and hybrid modes share the same lowering, field map, relation adapters, view engines, security middleware and audit sink. Panel is a client of the app's existing REST surface and never creates a second CRUD API. Provider drivers stay selected by `src/config/*.ts` sections; Panel never exports a provider adapter as a construct.

**Tech Stack:** Bun 1.4.0, strict TypeScript, shadcn-sourced components compiled into `@kwivajs/ui-kit` over `@base-ui/react` primitives, `@phosphor-icons/react` as the only icon set, Tailwind v4 with oklch semantic tokens, `motion` only where CSS cannot express an interaction, `@tanstack/react-table` v9, `@tanstack/react-virtual`, `dnd-kit`, `recharts`, `cmdk` (only as the sealed engine under shadcn `Command`), `@kwivajs/core` frozen model IR, `@kwivajs/auth` policies and gates, `@kwivajs/client` TanStack Query hooks and `useForm`, `@kwivajs/http` controllers, `@kwivajs/data` query contract and Postgres FTS, `@kwivajs/jobs`, `@kwivajs/events`, `@kwivajs/storage`, `@kwivajs/mcp`, and functionality gates under `test/functionality/`.

**Spec:**

- `docs/features/ui-kit.md` — design language, Base UI component inventory, Phosphor icon registry, strict reference parity contract
- `docs/framework/06-package-map.md`
- `docs/framework/07-feature-catalog.md`
- `docs/framework/project-structure.md`
- `docs/framework/09-client.md`, `docs/framework/10-database.md`, `docs/framework/11-server.md`, `docs/framework/12-ui.md`
- `docs/framework/adr/ADR-0009-definex-surface-covenant.md`
- `docs/framework/adr/ADR-0013-convention-based-assembly.md`
- `docs/framework/adr/ADR-0024-shared-boot-seam.md`
- `docs/framework/adr/ADR-0025-adr-numbering-registry.md`
- `docs/framework/adr/ADR-0108-app-feature-modules.md`
- `docs/framework/adr/ADR-0138-dependency-injection-model.md`
- `docs/framework/adr/ADR-0139-public-api-standard.md`
- `docs/framework/adr/ADR-0141-better-auth-sole-engine.md`
- `docs/integrations/neon.md`, `docs/integrations/cloudflare.md`

**Document map:** `docs/features/panel.md` is the canonical plan for the back office. `docs/features/ui-kit.md` is the canonical plan for its visual layer. `docs/features/studio.md` and `docs/features/admin.md` are superseded historical plans. `docs/features/cms.md` is a separately installed content package built on Panel. `docs/features/cloud.md` is the hosted control plane. `docs/features/ai-builder.md` generates reviewed source patches.

**Audience and outcome:** Framework and package maintainers. After implementation a developer installs `@kwivajs/panel`, enables one `src/config/panel.ts` section, runs `kwiva dev`, and gets a polished back office at `/panel`. The same panel ships in local Bun, Neon Functions and Cloudflare Worker builds.

**Design reference:** The visual language is derived from the Nexora CRM UI (`C:\Users\MartinsDevSpace\Desktop\projects\nexora-crm`): neutral oklch tokens, compact density, inset sidebar, 56px topbar, restrained cards, KPI cards with sparklines, command palette, sheet-based forms, Kanban board and dense tables. The **calendar surface is deliberately skipped** — no calendar view, calendar page or date-picker engine. See `docs/features/ui-kit.md` for the full token and component contract.

---

## Global constraints

- Runtime and package manager are Bun 1.4.0. Use `bun install`, `bun test`, `bun x`.
- App code imports only `@kwivajs/*`. `@base-ui/react`, shadcn-generated source, Phosphor, Tailwind, React, React DOM, TanStack Table, TanStack Virtual, dnd-kit, Recharts, cmdk, motion, Elysia, Eden, TanStack Query, Kysely, PGLite, Bun.SQL, evlog, Keyv, files-sdk and MCP SDK imports stay inside their owning packages.
- Every public app-facing construct ships a `defineX` factory **and** a `kwiva make:<construct>` generator whose template calls the factory (ADR-0009, coding standard rules 5 and 8).
- Provider adapters are configuration, not constructs. `src/config/{database,auth,storage,cache,kv,search,mcp,jobs}.ts` name a driver and env-var references. Engine builders stay internal (`createX`, installers) and are never exported as `defineX` (coding standard rule 6). Panel config never holds credentials, tokens or SDK clients.
- The `@kwivajs/*` dependency graph is strictly acyclic (ADR-0009). `@kwivajs/core` has zero `@kwivajs/*` dependencies. No package depends on `@kwivajs/cli`. `@kwivajs/ui-kit` has no `@kwivajs/*` dependency and `@kwivajs/ui` does not depend on it; `panel → ui-kit` is the design-system edge. `cms → panel`, never `panel → cms`.
- The model IR is frozen and additive-only; `MODEL_IR_VERSION` remains `1`.
- `PanelManifest` v1 is frozen additive-only, deterministic, data-only: no closures, DB handles, credentials, absolute paths or timestamps.
- Configuration uses one `defineConfig` file per section under `src/config/`, file name equal to the section key (ADR-0013).
- Public barrel exports are additive-only; existing symbols are never removed or renamed in additive work.
- New source files are at most 400 lines, new non-test functions at most 80 lines; baselines may only shrink.
- Every domain folder under `packages/*/src/` has an `index.ts`; unit tests are co-located, integration fixtures and snapshots live under `src/tests/`.
- Logging in framework runtime code goes through `@kwivajs/core`'s logger; no ad-hoc `console.log`.
- Generated source contains no timestamps, absolute local paths, credentials, connection strings or provider management calls.
- Every rendered panel, resource, field, action, lens, metric, widget, page and tool is authorized on the server. UI hiding is cosmetic only.
- V1 compiles descriptors from TypeScript source. V1 does not execute arbitrary UI configuration stored in the database, does not upload plugins, and does not run arbitrary plugin code.
- Lenses, filters and metrics use typed, whitelisted query descriptors. There is no raw SQL escape hatch and no string-expression metric.
- No calendar view, calendar page, calendar widget or calendar field. Date and date-range fields use styled native inputs from ui-kit; no `react-day-picker` engine and no `definePanelView("calendar")`. Dashboard date ranges keep the reference trigger shape but open presets plus native inputs.
- The Nexora reference is a strict **UI/UX** contract: shell anatomy, hierarchy, spacing, states and interaction patterns. Panel does not reproduce the CRM demo product (leads, deals, companies, team, reports, calendar); its content is Kwiva's own resources and operations.
- Base UI is the only primitive engine, and Phosphor is the only icon set; both rules are owned and verified by `@kwivajs/ui-kit`.

---

## 0. Product boundary

`@kwivajs/panel` is an opt-in route tree inside a Kwiva app, mounted at `/panel` by default. It reads the app's models, policies, jobs, storage disks, search indexes, MCP tools and settings. It uses the app's session and authorization.

Panel is not:

- A separately deployed admin application or a hosted control plane.
- A provider dashboard for Neon, Cloudflare, domains, deployments, secrets or billing.
- A visual page builder, a runtime UI descriptor store or a plugin runtime.
- A content authoring system — that is `@kwivajs/cms`.
- A replacement for auth, policies, gates, tenancy, the REST surface or `@kwivajs/data`.
- A second CRUD implementation.
- A prompt-to-app builder — that is `@kwivajs/ai`.
- A calendar application.

### 0.1 Ownership

| Concern                                                                             | Owner                               | Packaging            | Document                      |
| ----------------------------------------------------------------------------------- | ----------------------------------- | -------------------- | ----------------------------- |
| Design tokens, shadcn/Base UI component source, icons, motion, charts, view engines | `@kwivajs/ui-kit`                   | Framework package    | `docs/features/ui-kit.md`     |
| Auth page patterns (presentation only)                                              | `@kwivajs/ui-kit/auth`              | Framework package    | `docs/features/ui-kit.md`     |
| Auth logic, sessions, redirects, login flows                                        | `@kwivajs/auth`                     | Framework package    | `docs/auth.md`                |
| Generated + curated back office, dashboards, ops screens                            | `@kwivajs/panel`                    | Separate package     | This plan                     |
| Content authoring, delivery, CMS extension families                                 | `@kwivajs/cms`, `@kwivajs/cms-*`    | Separate packages    | `docs/features/cms.md`        |
| Hosted projects, deployments, domains, security, observability                      | `@kwivajs/cloud`, `@kwivajs/deploy` | Hosted product       | `docs/features/cloud.md`      |
| Prompt-to-app source patch generation                                               | `@kwivajs/ai`                       | Cloud-hosted builder | `docs/features/ai-builder.md` |

### 0.2 Modes

| Mode               | Meaning                                                                    |
| ------------------ | -------------------------------------------------------------------------- |
| `generated`        | CRUD and ops screens derived from the frozen model IR and discovered units |
| `curated`          | Only declared `definePanel*` constructs produce screens                    |
| `hybrid` (default) | Generated screens plus curated additions and overrides                     |

Default conflict policy is `curated-wins-redirect-generated`: a curated resource claiming a generated model makes the generated route redirect to the curated one. Alternatives are `suppress-generated` and `coexist`. Conflicts are detected at build time and printed by `kwiva panel:doctor`.

### 0.3 Relationship to the superseded plans

`@kwivajs/panel` absorbs the generated-screen responsibilities of the Studio plan and the composition responsibilities of the Admin plan. There are no compatibility shims: neither package exists in source. `docs/features/studio.md` and `docs/features/admin.md` remain as historical rationale and point here. Their reserved ADR blocks are merged into the Panel block by `ADR-0025`.

---

## 1. Reading order

Read before implementing a wave:

1. `docs/features/ui-kit.md` for tokens, Base UI source, Phosphor icons, motion and the strict reference parity contract.
2. `docs/framework/adr/ADR-0009-definex-surface-covenant.md` for factories and engine seals.
3. `docs/framework/adr/ADR-0013-convention-based-assembly.md` for config and folder rules.
4. `docs/framework/adr/ADR-0024-shared-boot-seam.md` for dev/test boot wiring.
5. `docs/framework/adr/ADR-0025-adr-numbering-registry.md` for ADR slots.
6. `docs/framework/adr/ADR-0108-app-feature-modules.md` for module mirroring and identity projection.
7. `docs/framework/adr/ADR-0138-dependency-injection-model.md`, `ADR-0139-public-api-standard.md` and `ADR-0141-better-auth-sole-engine.md` for current runtime contracts.
8. `docs/framework/09-client.md`, `10-database.md`, `11-server.md` and `12-ui.md` for the surfaces Panel composes.
9. `archive/docs/framework/platform/04-studio.md` for the original generated-screen guarantees (historical).
10. `docs/research/11-laravel.md` and `docs/research/10-questpie.md` for Nova/Filament/Questpie lineage.

---

## 2. Package structure

```text
packages/panel/
  package.json
  tsconfig.json
  README.md                       # opens with its ADR + engine header comment
  src/
    index.ts                      # browser-safe constructs
    config/                       # PanelConfig types, defaults, validation (validation in /server)
    manifest/                     # PanelManifest, descriptors, merge, dedupe, validation
    resources/                    # resource lowering and field mapping
    fields/                       # field kind registry and server-side visibility
    relations/                    # relation adapters and ability checks
    actions/                      # sync/queued runners, replay protection, undo
    pages/                        # generated page builders (definePage lowering)
    views/                        # table/board/timeline/gallery/split descriptors
    dashboards/                   # metric runner, widget grid, saved dashboards
    analytics/                    # typed aggregation engine and cache
    search/                       # ranked search, scopes, recents
    commands/                     # palette registry, shortcut registry
    notifications/                # channels, preferences, digest
    collaboration/                # comments, mentions, attachments, subscriptions, shares
    imports/                      # import wizard descriptor and row runner
    exports/                      # export descriptor and signed download runner
    ops/                          # app-local ops screen descriptors and adapter contracts
    security/                     # ability ladder, tenant injection, policy scoping
    audit/                        # event sink, redaction, diff
    preferences/                  # per-user panel preferences
    persistence/                  # internal models, migrations descriptors, pruning jobs
    modules/                      # module scope projection and descriptor identity
    shell/                        # shell composition, nav tree, breadcrumbs
    types/                        # public types consumed by other packages
    tests/
      fixtures/
      integration/
      types/
      __snapshots__/
  server.ts                       # @kwivajs/panel/server entry
  ops.ts                          # @kwivajs/panel/ops entry (lazy)
  build.ts                        # @kwivajs/panel/build entry (codegen + asset descriptors)
```

Subpaths:

| Subpath                   | Environment        | Contents                                                                                            |
| ------------------------- | ------------------ | --------------------------------------------------------------------------------------------------- |
| `@kwivajs/panel`          | Browser and SSR    | `definePanel*` factories, descriptors, compose helpers, shell types                                 |
| `@kwivajs/panel/manifest` | Browser and server | `PanelManifest`, builders, merge/dedupe, validation                                                 |
| `@kwivajs/panel/server`   | Server only        | `createPanelController`, config validation, runners, adapters, audit explorer over `@kwivajs/audit` |
| `@kwivajs/panel/ops`      | Browser and server | Ops screen descriptors and capability contracts; lazy-loaded                                        |
| `@kwivajs/panel/build`    | Build time         | Deterministic codegen descriptors and asset descriptors; consumed by CLI and provider builds        |

Dependency edges:

```text
@kwivajs/ui-kit       → no @kwivajs/* dependency (react/react-dom are peers)
@kwivajs/panel        → core, ui, ui-kit, client, auth, http, data, events, jobs, audit
@kwivajs/panel/server → core, http, data, auth, events, jobs, storage, mcp, mail, audit
@kwivajs/panel/ops    → internal boundary: panel root + ui-kit (no provider SDK imports)
@kwivajs/cms          → panel, ui-kit
@kwivajs/cli          → panel/manifest, panel/build, panel/server (command wiring)
@kwivajs/testing      → panel/server (boot-seam validation only)
```

The audit trail lives in `@kwivajs/audit` (ADR-0142): Panel's audit explorer and ops screens read the shared `audit_events` log, and Panel no longer owns a second sink or table. `@kwivajs/panel` must not depend on `@kwivajs/cli`, `@kwivajs/testing`, `@kwivajs/cloud`, `@kwivajs/neon`, `@kwivajs/cloudflare`, `@kwivajs/cms` or any provider SDK. `@kwivajs/core` must not depend on `@kwivajs/panel`.

### 2.1 One `panel` discovery kind

Panel adds **one** unit kind to `@kwivajs/core`, not eighteen. The kernel stays generic and Panel owns its taxonomy.

```ts
// packages/core/src/app/discover.ts
export type UnitKind = ... | "panel";
export const DEFAULT_FOLDERS: Record<UnitKind, string> = {
  ...,
  panel: "src/app/panel",
};
```

Rules:

- `panel` discovery is recursive (like `pages`) and accepts only objects tagged with a Panel descriptor `kind` (`panel`, `panel.resource`, `panel.relation-manager`, `panel.page`, …, `panel.command`). Untagged exports are ignored; helpers belong in subfolders.
- The accept predicate is a generic discovery option, not a Panel import in core: `discoverFolderAt(root, folder, "panel", { accept })`. Core never names a Panel type.
- `AppDefinition` gains one additive array: `panel?: PanelUnit[]` (opaque seam, like `modules`). `assemble-global.ts` maps the `panel` kind to it. No 18-array expansion and no 18-way module registry.
- Modules mirror automatically (ADR-0108): `src/modules/<scope>/panel/**` is discovered by the same kind. Panel projects module identity as `<scope>.<ConstName>` for resources, pages, widgets, actions, tools, commands, filters, lenses, metrics, charts, stats, notifications, imports and exports. `definePanel` may appear only once globally or once per module with a unique base path; duplicate base paths fail.
- The 18 folders remain Panel's own taxonomy under `src/app/panel/` and are mirrored inside each module: `panels/`, `resources/`, `relations/`, `pages/`, `widgets/`, `actions/`, `fields/`, `filters/`, `lenses/`, `metrics/`, `notifications/`, `tools/`, `views/`, `charts/`, `stats/`, `imports/`, `exports/`, `commands/`.
- `@kwivajs/cli` calls `discoverAppKind(root, "panel")` for codegen; `@kwivajs/testing` reads `registry.panel` when `config.panel` exists. Both see the same units, including modules.
- One descriptor per file; the file's const name is the identity. A file exporting two tagged descriptors is a validation error.
- Panel's internal units (models, jobs, listeners) use the existing additive `models` / `jobs` / `listeners` arrays through a shared `panelInternalUnits(config)` helper merged by both the boot seam and the CLI. They are never discovered from app folders.

Why one kind instead of eighteen: the kernel only needs to know "there are Panel units here". Eighteen kinds would add eighteen entries to every module registry and eighteen additive arrays for no runtime benefit, and would make the kernel name a package's internal taxonomy. One recursive kind plus an accept predicate preserves ADR-0013 discovery and ADR-0108 mirroring with a single kernel change.

---

## 3. Configuration

### 3.1 `src/config/panel.ts`

```ts
// src/config/panel.ts
import { defineConfig } from "@kwivajs/core";
import type { PanelConfigInput } from "@kwivajs/panel";

export default defineConfig<PanelConfigInput>({
  enabled: true,
  route: "/panel", // primary base: shell, RPC and shared pages
  mode: "hybrid",
  defaultPanel: "OperationsPanel", // must be the panel mounted at `route`
  conflictPolicy: "curated-wins-redirect-generated",

  auth: { ability: "panel.access", tenantBypassAbility: "panel.tenant.bypass" },

  // Identity only; visual values live under `theme`.
  branding: {
    title: "Operations",
    logo: "/brand.svg",
    mark: "/mark.svg",
    favicon: "/favicon.ico",
  },

  theme: {
    default: "system",
    allowSwitch: true,
    highContrast: true,
    accent: "neutral",
    presets: ["neutral", "blue", "violet", "emerald", "amber", "rose"],
    radius: "default",
    density: "comfortable",
    font: "geist",
  },

  // Reference shell anatomy: inset sidebar, icon collapse, left side.
  layout: { shell: "inset", collapsible: "icon", side: "left" },

  navigation: {
    style: "sidebar",
    commandPalette: true,
    groups: "auto",
    persist: "cookie",
    shortcut: "b",
  },

  // themeToggle/userMenu live in the sidebar footer; the header keeps the
  // reference anatomy (trigger, divider, title, search, notifications, Create).
  header: {
    search: true,
    notifications: true,
    create: true,
    themeToggle: false,
    userMenu: false,
    breadcrumbs: false,
  },

  features: {
    dashboard: true,
    globalSearch: true,
    audit: true,
    queue: true,
    schedule: true,
    users: true,
    sessions: true,
    tenants: true,
    storage: true,
    search: true,
    mcp: true,
    settings: true,
    events: false,
    health: true,
    impersonation: false,
  },

  // `include: "*"` plus `exclude` decides which models are lowered.
  generated: {
    models: { include: "*", exclude: [], groupBy: "permission" },
  },

  resources: {
    perPage: 25,
    perPageOptions: [10, 25, 50, 100], // must include perPage
    trash: true,
    export: true,
    import: true,
    inlineEdit: true,
    bulkEdit: true,
  },

  views: {
    default: "table", // must be in `enabled`
    enabled: ["table", "board", "timeline", "gallery", "split"],
    board: { groupBy: undefined, wipLimits: false },
    timeline: { dateField: undefined },
    gallery: { coverField: undefined },
    split: { enabled: true },
  },

  forms: {
    layout: "sections",
    autosave: false,
    unsavedGuard: true,
    maxUploadMb: 20,
  },

  dashboard: {
    default: undefined,
    dateRange: "last30",
    compare: true,
    refreshSeconds: 60,
    grid: { columns: 12, rowHeight: 80, draggable: true, resizable: true },
  },

  search: { minChars: 2, debounceMs: 200, limit: 8, scopes: true, recent: 8 },

  notifications: {
    center: true,
    toast: true,
    database: true,
    mail: false,
    broadcast: false,
    digest: "daily",
  },

  audit: {
    enabled: true,
    redact: ["password", "token", "secret"],
    diff: true,
    export: true,
  },

  // Controls which internal tables are mounted with the collaboration pack.
  collaboration: {
    comments: true,
    attachments: true,
    subscriptions: true,
    shares: true,
    sharing: { ttlDays: 7, readOnly: true },
  },

  uploads: {
    maxMb: 20, // must be <= forms.maxUploadMb
    accept: [
      "application/pdf",
      "image/png",
      "image/jpeg",
      "text/csv",
      "application/json",
    ],
  },

  tenancy: { scope: "auto", allowPlatformAdmin: true, switcher: true },
  preferences: { store: "database" },
  i18n: { locale: "en", fallback: "en", rtl: "auto" },

  performance: {
    virtualizeAfter: 100,
    prefetch: true,
    optimistic: true,
    skeletons: true,
  },

  // Per-domain retention for the queued prune job.
  retention: {
    auditDays: 365,
    notificationDays: 90,
    exportDays: 30,
    importDays: 30,
    revisionDays: 365,
    actionDays: 90,
  },

  dev: { gallery: true, diagnostics: true },
});
```

`enabled: false` is a true no-op: no routes, pages, assets, manifest entries, RPC endpoints or client chunk.

`route` is the primary base: the shell entry, the `_rpc` surface and the shared pages live there, and `defaultPanel` names the panel mounted at it. Additional panels declared with `definePanel` must use a different base (`/admin`, `/ops`) and are validated for duplicates and nested prefixes. `PanelConfig` is a plain `defineConfig` section typed as `PanelConfigInput` (ADR-0013), never a factory. Sidebar state, theme, density and date range are UI preferences persisted through the preferences store; `src/config/panel.ts` only sets their defaults.

### 3.2 Driver selection lives elsewhere

Panel never names a provider driver. It reads capability from the owning section:

| Panel feature                                | Config section that selects the driver                 |
| -------------------------------------------- | ------------------------------------------------------ |
| Storage ops screen, uploads                  | `src/config/storage.ts`                                |
| Search playground and global search fallback | `src/config/search.ts`                                 |
| Cache/metrics caching                        | `src/config/cache.ts`                                  |
| Queue and schedule screens                   | `src/config/jobs.ts` (or the jobs section that exists) |
| MCP tools screen                             | `src/config/mcp.ts`                                    |
| Auth, sessions, impersonation                | `src/config/auth.ts`                                   |
| Database-backed preferences, audit           | `src/config/database.ts`                               |

Panel's internal ops builders are named `createQueueAdapter`, `createStorageAdapter`, and so on. They are internal `createX` functions, never `defineX`, and are chosen by capability detection plus config — never exported to app code (coding standard rules 5–6).

---

## 4. Routes

| Route                               | Owner               |
| ----------------------------------- | ------------------- |
| `{base}`                            | Dashboard           |
| `{base}/{resource}`                 | Resource list       |
| `{base}/{resource}/new`             | Create              |
| `{base}/{resource}/{id}`            | Detail              |
| `{base}/{resource}/{id}/edit`       | Edit                |
| `{base}/{resource}/{id}/{relation}` | Relation manager    |
| `{base}/pages/{page}`               | Custom page         |
| `{base}/tools/{tool}`               | Tool                |
| `{base}/settings/{section}`         | Settings            |
| `{base}/notifications`              | Notification center |
| `{base}/audit`                      | Audit explorer      |
| `{base}/search`                     | Search results      |
| `{base}/imports/{import}`           | Import wizard       |
| `{base}/exports/{export}`           | Export status       |
| `{base}/_rpc/*`                     | Panel RPC           |

Default base is `/panel`; apps may set `/admin`. Reserved slugs (`pages`, `tools`, `settings`, `notifications`, `audit`, `search`, `imports`, `exports`, `_rpc`) are validated at build time. A resource may set `slug` to escape a reserved word or resolve a model-name collision; the default slug is the model's REST segment (pluralized snake case) so Panel and `/api` agree.

Multiple panels per app are allowed: each `definePanel` declares its own base path, but they share the manifest, nav tree and lowering pipeline. Panel routes are emitted as real page files under `src/.kwiva/pages/panel/**`; they are ordinary discovered pages, so the route tree, typed links, layouts, hydration and asset manifest all come from the existing `@kwivajs/ui` pipeline. There is no separate Panel client entry, hydration root or asset system.

Panel adds no demo routes. The reference CRM's `/leads`, `/deals`, `/companies`, `/team`, `/reports` and `/calendar` routes are not reproduced; `/panel` serves the app's own resources and operations.

---

## 5. Construct system — 18 factories

| #   | Factory                      | Suffix            | Folder                        | Generator                     | Purpose                            |
| --- | ---------------------------- | ----------------- | ----------------------------- | ----------------------------- | ---------------------------------- |
| 1   | `definePanel`                | `Panel`           | `src/app/panel/panels`        | `make:panel`                  | Panel base path, guard, theme, nav |
| 2   | `definePanelResource`        | `Resource`        | `src/app/panel/resources`     | `make:panel-resource`         | Model-backed CRUD resource         |
| 3   | `definePanelRelationManager` | `RelationManager` | `src/app/panel/relations`     | `make:panel-relation-manager` | Relation tab/table/form            |
| 4   | `definePanelPage`            | `Page`            | `src/app/panel/pages`         | `make:panel-page`             | Custom page or ops-screen override |
| 5   | `definePanelWidget`          | `Widget`          | `src/app/panel/widgets`       | `make:panel-widget`           | Dashboard widget                   |
| 6   | `definePanelAction`          | `Action`          | `src/app/panel/actions`       | `make:panel-action`           | Row/bulk/global/modal action       |
| 7   | `definePanelField`           | `Field`           | `src/app/panel/fields`        | `make:panel-field`            | Custom field type                  |
| 8   | `definePanelFilter`          | `Filter`          | `src/app/panel/filters`       | `make:panel-filter`           | Custom filter                      |
| 9   | `definePanelLens`            | `Lens`            | `src/app/panel/lenses`        | `make:panel-lens`             | Named query variant                |
| 10  | `definePanelMetric`          | `Metric`          | `src/app/panel/metrics`       | `make:panel-metric`           | Typed aggregation                  |
| 11  | `definePanelNotification`    | `Notification`    | `src/app/panel/notifications` | `make:panel-notification`     | Notification definition            |
| 12  | `definePanelTool`            | `Tool`            | `src/app/panel/tools`         | `make:panel-tool`             | Nav-level utility                  |
| 13  | `definePanelView`            | `View`            | `src/app/panel/views`         | `make:panel-view`             | Table/board/timeline/gallery/split |
| 14  | `definePanelChart`           | `Chart`           | `src/app/panel/charts`        | `make:panel-chart`            | Chart bound to a metric            |
| 15  | `definePanelStat`            | `Stat`            | `src/app/panel/stats`         | `make:panel-stat`             | KPI/stat card                      |
| 16  | `definePanelImport`          | `Import`          | `src/app/panel/imports`       | `make:panel-import`           | Import definition                  |
| 17  | `definePanelExport`          | `Export`          | `src/app/panel/exports`       | `make:panel-export`           | Export definition                  |
| 18  | `definePanelCommand`         | `Command`         | `src/app/panel/commands`      | `make:panel-command`          | Palette entry / shortcut           |

Every factory returns a frozen, data-only descriptor tagged with its `kind` (`panel`, `panel.resource`, `panel.relation-manager`, …). The const name is the identity; no factory accepts a string name argument. Module units project as `<scope>.<ConstName>` (ADR-0108). Cross-descriptor references are const references (`actions: [PublishPostAction]`), not lowercase strings. Strings remain only for model field names, relation names, and ops-screen override ids.

Minimum option contract (finalized in B1; every row also accepts `label`, `ability`, `navigation` where meaningful):

| Factory                      | Required                        | Owns                                                                         |
| ---------------------------- | ------------------------------- | ---------------------------------------------------------------------------- |
| `definePanel`                | none (route defaults to config) | base path, guard, theme, nav groups                                          |
| `definePanelResource`        | `model`                         | slug, list/detail/form, fields, actions, relations, views, scopes, abilities |
| `definePanelRelationManager` | `relationship`                  | table/form, attach/detach/reorder, inline create                             |
| `definePanelPage`            | `component` or `override`       | route slug, nav entry, ability                                               |
| `definePanelWidget`          | `component` or `metric`         | dashboard membership, span, refresh                                          |
| `definePanelAction`          | `handler` or `route`            | scope, form, queued, confirm, undo, ability                                  |
| `definePanelField`           | `kind`                          | renderer, cell renderer, validator, filter support, field abilities          |
| `definePanelFilter`          | `field`                         | kind, options, default                                                       |
| `definePanelLens`            | `query`                         | label, filters, sorts, limits                                                |
| `definePanelMetric`          | `aggregation`                   | range, cache, ability                                                        |
| `definePanelNotification`    | `channels`                      | kind, template, preference key                                               |
| `definePanelTool`            | `component` or `route`          | icon, ability, order                                                         |
| `definePanelView`            | `kind`                          | columns, group by, cover, date field                                         |
| `definePanelChart`           | `metric`                        | chart type, options, span                                                    |
| `definePanelStat`            | `metric`                        | format, trend, sparkline                                                     |
| `definePanelImport`          | `resource`                      | columns, mapping, chunk size, dry run                                        |
| `definePanelExport`          | `resource`                      | columns, format, caps, disk                                                  |
| `definePanelCommand`         | `run` or `href`                 | shortcut, group, ability                                                     |

`definePanelScreen` is deliberately dropped. Screen overrides live on the resource:

```ts
definePanelResource(Post, {
  screens: {
    list: CustomPostList,
    detail: CustomPostDetail,
  },
});
```

Generated ops screens are overridden with:

```ts
definePanelPage({ override: "ops.queue", component: QueuePage });
```

`definePanelView` supports exactly five kinds: `table`, `board`, `timeline`, `gallery`, `split`. There is no calendar kind.

Dashboards are composed, not a nineteenth factory: `definePanelWidget` declares `dashboard` membership and grid span, `definePanelChart`/`definePanelStat` are widget payloads, and `src/config/panel.ts` sets the default dashboard. Saved dashboards are rows in `panel_dashboards`.

### 5.1 Factory example

```ts
// src/app/panel/resources/post-resource.ts
import { definePanelResource } from "@kwivajs/panel";
import { ArchivePostAction, PublishPostAction } from "../actions/post-actions";
import { Post } from "../../models/post";

export const PostResource = definePanelResource(Post, {
  slug: "posts",
  label: "Posts",
  navigation: { group: "Content", icon: "article" },
  list: {
    columns: ["title", "author", "status", "publishedAt"],
    filters: ["status", "author", "publishedAt"],
    defaultView: "table",
    views: ["table", "timeline", "split"],
  },
  actions: [PublishPostAction, ArchivePostAction],
  relations: { comments: { inlineCreate: true } },
});
```

Icon names resolve through the ui-kit Phosphor registry (`docs/features/ui-kit.md`), never through a framework-owned icon package import in app code.

---

## 6. Manifest

`PanelManifest` schema version `1`, additive-only, deterministic, data-only. It is a frozen cross-package contract (coding standard rule 7): `export const PANEL_MANIFEST_VERSION = 1 as const`.

```ts
export const PANEL_MANIFEST_VERSION = 1 as const;

export interface PanelManifest {
  readonly schemaVersion: typeof PANEL_MANIFEST_VERSION;
  readonly mode: "generated" | "curated" | "hybrid";
  readonly features: PanelFeatureFlags;
  readonly models: readonly PanelModelDescriptor[];
  readonly panels: readonly PanelDescriptor[];
  readonly resources: readonly PanelResourceDescriptor[];
  readonly relationManagers: readonly PanelRelationManagerDescriptor[];
  readonly pages: readonly PanelPageDescriptor[];
  readonly widgets: readonly PanelWidgetDescriptor[];
  readonly actions: readonly PanelActionDescriptor[];
  readonly fields: readonly PanelFieldDescriptor[];
  readonly filters: readonly PanelFilterDescriptor[];
  readonly lenses: readonly PanelLensDescriptor[];
  readonly metrics: readonly PanelMetricDescriptor[];
  readonly notifications: readonly PanelNotificationDescriptor[];
  readonly tools: readonly PanelToolDescriptor[];
  readonly views: readonly PanelViewDescriptor[];
  readonly charts: readonly PanelChartDescriptor[];
  readonly stats: readonly PanelStatDescriptor[];
  readonly imports: readonly PanelImportDescriptor[];
  readonly exports: readonly PanelExportDescriptor[];
  readonly commands: readonly PanelCommandDescriptor[];
  readonly dashboards: readonly PanelDashboardDescriptor[];
  readonly navigation: readonly PanelNavDescriptor[];
}
```

Rules:

- `route` lives on each `PanelDescriptor`, not at the manifest root; multiple panels share one manifest.
- Assets are not part of the manifest. The build emits `asset-manifest.gen.json` in the `@kwivajs/ui` `AssetManifest` shape, and pages inject the entry and CSS from it.
- No model instances, DB handles, closures, credentials, secrets, provider clients, absolute paths or timestamps.
- Descriptors are immutable and sorted by stable key. Module-scoped descriptors carry `key: "<scope>.<ConstName>"` and `module: "<scope>"`.
- Unknown fields are ignored by older builds; unknown versions fail with an actionable error naming the manifest file and expected version.
- Merge order: generated descriptors → curated descriptors → overrides. Duplicate keys log a warning and apply the conflict policy.
- `navigation` and `dashboards` are derived deterministically from descriptors and config; they are included so the client never re-derives a different tree.

Generated artifacts:

```text
src/.kwiva/types/panel.manifest.gen.ts
src/.kwiva/types/panel.server.gen.ts
```

Generated pages are real page modules, not a single manifest file:

```text
src/.kwiva/pages/panel/**            # generated by `kwiva panel:build`; gitignored and watch-ignored
src/ui/layouts/panel/index.tsx   # written once by `kwiva panel:install`, then app-owned
```

`src/.kwiva/pages/panel/` is listed in `.gitignore` and treated as ignorable by `kwiva dev`'s watcher, so codegen cannot trigger a rebuild loop. `panel:build` is idempotent and writes only changed files. Because the pages are ordinary discovered `definePage` modules, they get route-tree entries, typed links, hydration and chunks from the existing pipeline.

CLI modules:

```text
packages/cli/src/codegen/panel-manifest.ts
packages/cli/src/codegen/panel-model-descriptors.ts
packages/cli/src/codegen/panel-lowering.ts
packages/cli/src/codegen/panel-pages.ts
packages/cli/src/codegen/panel-route-map.ts
packages/cli/src/codegen/panel-views.ts
packages/cli/src/codegen/panel-dashboard.ts
packages/cli/src/codegen/panel-internal-units.ts
packages/cli/src/codegen/ui-icon-names.ts
packages/cli/src/codegen/ui-css-entry.ts
```

Platform commands:

```text
kwiva panel:install   # internal migrations, layout, config stub, feature tables
kwiva panel:build     # manifest + page codegen
kwiva panel:doctor    # conflicts, capabilities, index advice, manifest diff
kwiva ui:add          # copy one ui-kit component into the app
kwiva ui:diff         # drift against the ui-kit source revision
kwiva ui:gallery      # render the parity gallery gate
```

````

---

## 7. Server surface

`@kwivajs/panel/server` exports `createPanelController`, `validatePanelConfig`, `buildPanelContext`, `createPanelRouter`, plus internal adapters and runners: audit explorer over `@kwivajs/audit`, policy scope, action runner, import runner, export runner, metric runner, preference store, search service, notification service.

RPC endpoints under `{base}/_rpc`:

| Endpoint                                        | Purpose                      |
| ----------------------------------------------- | ---------------------------- |
| `POST action`                                   | Run sync or queued action    |
| `POST import` / `GET import/:id`                | Start and poll import        |
| `POST export` / `GET export/:id`                | Start, poll, download export |
| `POST metrics`                                  | Batch metric queries         |
| `GET search`                                    | Global search                |
| `GET notifications` / `POST notifications/read` | Notification center          |
| `GET/PUT preferences`                           | User preferences             |
| `GET/POST views`                                | Saved views                  |
| `POST comments`                                 | Comments                     |
| `POST attachments`                              | Uploads                      |
| `GET audit`                                     | Audit query                  |
| `GET health`                                    | Diagnostics                  |

Every endpoint is guarded by the ability ladder, CSRF-protected via the existing session middleware, rate-limited, tenant-scoped and audited. CRUD continues to use the app's REST surface.

### 7.1 REST query contract

The framework docs already promise `GET /api/posts` "with filters, pagination" (`10-database.md`, `11-server.md`); the current REST spec only reads pagination. Panel is the first consumer that needs the promise kept, so this is a `@kwivajs/data` prerequisite, not a Panel private API.

`@kwivajs/data` adds two pure exports and applies them in `restRoutes`:

```ts
export interface RestQueryOptions {
  readonly fields: ReadonlySet<string>;       // declared model fields
  readonly relations: ReadonlySet<string>;    // declared relation names
  readonly searchable?: boolean;               // model has a search block
  readonly softDelete?: boolean;
  readonly maxPerPage?: number;                // default 100
  readonly maxInValues?: number;               // default 100
  readonly maxSortKeys?: number;               // default 3
}

export function parseRestQuery(
  query: Record<string, string | string[] | undefined>,
  options: RestQueryOptions
): RestQueryPlan;

export function applyRestQuery<F extends FieldsRecord>(
  builder: QueryBuilder<F, RowOf<F>>,
  plan: RestQueryPlan
): QueryBuilder<F, RowOf<F>>;
````

| Parameter                                   | Meaning                                                                       |
| ------------------------------------------- | ----------------------------------------------------------------------------- |
| `filter.<field>=value`                      | Equality; repeated values are OR                                              |
| `filter.<field>[gte]` `[lte]` `[gt]` `[lt]` | Range                                                                         |
| `filter.<field>[in]=a,b`                    | Set (capped by `maxInValues`)                                                 |
| `filter.<field>[null]=true`                 | Null check                                                                    |
| `filter.<relation>.<field>=value`           | Filter through one declared relation                                          |
| `sort=-createdAt,title`                     | Multi-sort, capped; only declared fields                                      |
| `q=term`                                    | Postgres FTS when the model is searchable, otherwise ILIKE over string fields |
| `withTrashed` / `onlyTrashed`               | Soft-delete models only                                                       |
| `include=relation`                          | Declared relations only, capped                                               |
| `fields=id,title`                           | Declared, visible fields only                                                 |
| `page`, `perPage`                           | Pagination, clamped 1–100                                                     |
| `meta=1`                                    | Return `{ data, meta }` instead of an array                                   |

Rules:

- Unknown fields, relations, operators and sort keys are rejected with `BAD_REQUEST`, never silently ignored.
- The parser is pure and engine-free. It never injects tenant scope; the REST access layer already requires a tenant and applies `tenant()`.
- `meta` is `{ page, perPage, total, lastPage, from, to, limited? }`. The array response stays the default for backward compatibility.
- Aggregates use the metric RPC endpoint, not the list endpoint.
- Trash restore/purge are RPC actions (`panel._rpc`), because the auto-REST surface exposes only `remove`.
- Input and output schemas are derived from the model IR as structural Standard Schema values (no validator engine import in `@kwivajs/data`). That makes the auto-REST routes introspectable, so `route-tree.gen.ts` can include them with real types.
- `collectRoutes` in `@kwivajs/cli` includes auto-REST specs (when model routes are enabled) and every boot-mounted controller, so `client.Post.list({ query })`, `client.PanelController.action(...)` and `kwiva route:list` match runtime exactly.

### 7.2 Internal units and tables

Panel's own persistence is internal, not app-declared. `@kwivajs/panel/server` exports `panelInternalUnits(config)` returning additive units:

```ts
{
  models: [...],   // PanelAuditEvent, PanelPreference, PanelSavedView, ... routes: false
  jobs: [...],     // pruning, import, export, digest
  listeners: [...],// audit and notification listeners
}
```

Both the boot seam (`@kwivajs/testing`) and the CLI (`db:*`, `panel:*`, codegen) merge this result through the same `loadAppDefinition` path when `config.panel` is enabled, so migrations, MCP, OpenAPI and tests see one model set. Internal models declare explicit names, `routes: false`, no `permission`, no search, and their own tables. They are never exposed through auto-REST.

Created by `kwiva panel:install` through `@kwivajs/data` migrations, not raw SQL:

| Table                   | Feature                          |
| ----------------------- | -------------------------------- |
| `audit_events`          | Core (owned by `@kwivajs/audit`) |
| `panel_preferences`     | Core                             |
| `panel_saved_views`     | Core                             |
| `panel_notifications`   | Core                             |
| `panel_action_requests` | Core                             |
| `panel_dashboards`      | Core                             |
| `panel_settings`        | Core                             |
| `panel_revisions`       | Core                             |
| `panel_imports`         | Import pack                      |
| `panel_exports`         | Export pack                      |
| `panel_comments`        | Collaboration pack               |
| `panel_attachments`     | Collaboration pack               |
| `panel_subscriptions`   | Collaboration pack               |
| `panel_shares`          | Sharing pack                     |

`kwiva panel:install --features=core,imports,comments` creates only the selected tables. Migration authorship stays in `@kwivajs/data`. `panel:install` is idempotent, and `panel:doctor` reports missing or drifted tables. Audit, notification, export, import, revision and action rows follow `retention.*` and are pruned by a queued job; user-scoped rows are included in the app's data-export and deletion paths.

---

## 8. Security model

1. Shell guard: `can(config.auth.ability)` on every page and RPC call.
2. Panel guard: each `definePanel` has its own ability.
3. Resource abilities: `view`, `create`, `update`, `delete`, `restore`, `forceDelete`, `export`, `import`, `audit`, `attach`, `detach`, `reorder`.
4. Field abilities: per-field visibility and editability enforced server-side through the REST field-policy seam (§8.2); hidden fields are not trusted on submit.
5. Action abilities: checked at enqueue and again at execution.
6. Lens safety: whitelisted fields, joins, sorts, filters and limits. No string SQL.
7. Metric safety: typed aggregations only, over declared columns.
8. Tenant injection: server injects `filter.<tenantField>=currentTenant()`; client overrides are ignored.
9. Tenant bypass: requires `panel.tenant.bypass`, shows a banner, writes an audit event.
10. Policy scoping: row-level filtering before pagination where a policy exposes a scope; otherwise a filtered page with `limited: true` in meta.
11. Soft delete: trash requires `viewTrashed`, restore requires `restore`, purge requires `forceDelete`.
12. Relation abilities: related model view plus attach/detach.
13. Conditional fields: evaluated server-side.
14. Import validation: schema, types, abilities, tenant and row limits.
15. Export redaction: guarded and configured fields never leave the server.
16. Audit: create/update/delete/restore/purge/action/import/export/tenant bypass/impersonation/share.
17. Impersonation: opt-in, audited, short-lived, bannered; uses the Better Auth admin plugin when it exposes the flow, otherwise deferred to V1.x.
18. CSRF: `csrf()` middleware from `@kwivajs/http`; no separate token in the bundle.
19. No provider access: Panel never calls Neon, Cloudflare or any management API.
20. Rate limits: `rateLimit()` on search, export, import, action and metric endpoints.

### 8.1 Ability mapping

Panel abilities are the UI vocabulary; model REST permissions remain the data gate. One table, owned by `@kwivajs/panel/server`:

| Panel ability                                              | REST action(s) | Model permission check                  |
| ---------------------------------------------------------- | -------------- | --------------------------------------- |
| `view`                                                     | `list`, `get`  | `<permission>.list`, `<permission>.get` |
| `create`                                                   | `create`       | `<permission>.create`                   |
| `update`                                                   | `update`       | `<permission>.update`                   |
| `delete`                                                   | `remove`       | `<permission>.remove`                   |
| `restore`, `forceDelete`                                   | RPC            | Panel checks plus model hook            |
| `export`, `import`, `audit`, `attach`, `detach`, `reorder` | RPC            | Panel checks                            |

Panel never weakens the model permission. When a model declares none, Panel's resource ability is the only gate and the policy still runs.

### 8.2 Field policy

Auto-REST returns every column and accepts every assignable column, so field abilities need an explicit seam. `RestAccess` gains an optional structural policy:

```ts
fieldPolicy?: {
  can(action: "read" | "write", field: string): boolean;
};
```

`restRoutes` applies it to row serialization and body sanitization. Panel supplies it from the resource's field abilities. If the policy is absent, behavior is unchanged. This keeps one CRUD API and makes "hidden fields are not trusted on submit" true.

### 8.3 Policy scoping

`whereCan` filters rows in memory, and global scopes are model-defined. Panel therefore offers `resource.scope(query, ctx)` for a real query-level predicate, plus `resource.authorizeRow(row, ctx)` as a fallback. When a page can only filter after fetching, the meta carries `limited: true`. A policy that exposes no scope is never silently treated as a full-data grant.

### 8.4 Shares and links

Share links are signed, expiring, revocable and read-only by default. They carry a share id, an ability ceiling, and a hash of the token; the raw token is never stored. Every open writes an audit event. Attachments use storage signed URLs with short TTLs.

### 8.5 Data lifecycle and audit integrity

- Audit diffs are redacted before write. `password`, `token`, `secret`, and configured keys never enter the row.
- Audit rows are append-only; updates and deletes are denied at the model layer. Optional hash chaining makes tampering detectable.
- Retention pruning covers audit, notifications, exports, imports, revisions and action requests.
- User export and deletion include preferences, views, dashboards, comments, attachments, subscriptions and shares.
- CSV/JSON exports prefix formula-leading cells (`=`, `+`, `-`, `@`) to prevent spreadsheet injection.
- Comments and rich text render as escaped text or sanitized Markdown; no raw HTML field exists in V1.

---

## 9. UX surfaces

### 9.0 Reference parity

Every authenticated surface renders inside the reference shell: inset collapsible sidebar (workspace switcher, grouped nav, user menu with theme toggle), 56px header (trigger, divider, title, search, notifications, Create), and a scrolling `p-4` main area. The ui-kit parity contract (`docs/features/ui-kit.md` §2.4) is the acceptance target for anatomy and spacing. Auth pages are `@kwivajs/ui-kit/auth` patterns wired by `@kwivajs/auth`, not Panel routes. Panel reproduces no CRM demo section.

### 9.1 Resource list

- Header: `text-2xl` title, description, one primary create action, export and bulk delete when selected.
- Toolbar: `h-8` search with left icon, segmented lens/status tabs, filter builder, column manager, density menu.
- Table card: `rounded-xl border`, 40px header, selection, sort, resize, reorder, pin, group, aggregate footer, row actions, inline edit.
- In-card pagination footer: page count, selected count, rows-per-page select, numbered pages.
- Views: `table`, `board`, `timeline`, `gallery`, `split`. No calendar.
- Pagination or virtual scroll; total count.
- Bulk bar with count, actions and clear.
- Deep-linkable empty, loading, error, forbidden and not-found states.

### 9.2 Record detail

- Header card: square avatar `size-14 rounded-xl`, title, status badge, meta row, primary actions, overflow, prev/next, favorite, share, subscribe.
- Body: `lg:grid-cols-3` with a 2/1 split; main column for relations/activity, rail for summary cards.
- Tabs: Overview, Relations, Activity, Notes, Files, Audit, Revisions.
- Summary rail: key facts, owner, tags, timestamps, tenant, quick actions; icon-labeled rows with `divide-y`.
- Inline edit with optimistic save.
- Activity feed grouped by day and filterable.
- Comments with mentions and attachments.
- Revisions with diff viewer and restore.
- Relation managers as tabs or cards.
- Keyboard: `e` edit, `n`/`p` next/prev, `Esc` back.

### 9.3 Forms

- Sheets for create/edit (right side, sticky footer, scrollable body), `sm:max-w-sm` for simple forms and `sm:max-w-xl` for complex ones.
- Full-page creation for long forms: centered `max-w-5xl`, 2/1 grid, sticky right rail.
- Sections, tabs and wizards.
- Conditional visibility and dependent selects.
- Repeaters and builders.
- Validation with server error mapping.
- Autosave drafts and unsaved-changes guard.
- File dropzone with progress.
- JSON, code and markdown editors (textarea/Markdown in V1; a sealed code-editor engine is a V1.x decision).
- Sticky footer with primary and secondary actions.
- Date and date-range fields use styled native inputs; no calendar popover. Date range is presets plus two native inputs.

### 9.4 Views

- Table, board, timeline, gallery, split.
- Per-view config: columns, group-by, cover field, card fields, sort, zoom.
- Keyboard alternatives to drag/drop.
- Switching views preserves filters and sort.

### 9.5 Dashboards

- 12-column grid, drag and resize, saved dashboards.
- Date range trigger keeps the reference shape (outline `sm` button, calendar icon, label, chevron) but opens presets plus two native date inputs; comparison period.
- Stat cards, charts, tables, lists, custom widgets.
- Drill-down from a chart segment into a filtered list.
- Refresh interval and manual refresh.
- Per-panel dashboards.
- No calendar widget.

### 9.6 Search and commands

- `⌘K` palette: navigate, create, run action, search records, switch tenant, toggle theme.
- Scoped search: `>` commands, `@` records.
- Recents and suggestions.
- `?` shortcut sheet and sequence shortcuts (`g` then `d`).
- Conflict detection for custom bindings.

### 9.7 Notifications

- Center page and header dropdown.
- Filters: all, unread, mentions.
- Mark read, mark all, bulk.
- Channels: toast, database, mail, broadcast.
- Preferences and digest.
- Grouping and snooze are deferred.

### 9.8 Operations

Available when the corresponding app unit or config section exists; otherwise the nav item is hidden and `kwiva panel:doctor` reports the missing capability.

- Queue: jobs, status, retry, prune, redacted payloads, throughput chart.
- Schedule: tasks, next/last run, run now, pause/resume, cron preview.
- Users: list, detail, roles, sessions, impersonate, ban, verify.
- Sessions: device, IP, last seen, revoke.
- Tenants: list, detail, members, plan, usage, switch, suspend.
- Storage: disks, usage, browse, upload, download, delete.
- Search: indexes, counts, playground, reindex, latency.
- MCP: tools, schemas, read-only badge, invoke console.
- Settings: app config sections (redacted), Panel preferences, and model-backed app settings when the app declares them; Panel does not invent an app settings model.
- Events: recent domain and job events.
- Health: runtime, dialect, migrations, routes, manifest, assets, adapters.
- Audit explorer: filters, diff, export.

### 9.9 Ops capability matrix

Each ops screen must name its real source API. A missing API is planned upstream work or the screen is hidden with a capability badge.

| Screen                   | Source today                                                     | Gap before D3                                   |
| ------------------------ | ---------------------------------------------------------------- | ----------------------------------------------- |
| Queue                    | `@kwivajs/jobs` queue metrics, failed jobs, retry                | runtime queue inspection/control handle         |
| Schedule                 | `@kwivajs/jobs` scheduler, task registry                         | pause/resume/run-now handle                     |
| Users, Sessions, Tenants | `@kwivajs/auth` Better Auth admin/organization bridge            | public list/manage helpers for Panel            |
| Impersonation            | Better Auth admin plugin (verify)                                | confirm support or defer to V1.x                |
| Storage                  | `@kwivajs/storage` `listAll`, `url`, `signedUrl`, `copy`, `move` | none for browse/download                        |
| Search                   | `@kwivajs/data` search config, `reindexSearch`, `probeSearch`    | index stats and playground helpers              |
| MCP                      | `@kwivajs/mcp` config and tools                                  | runtime tool inventory outside the CLI          |
| Settings                 | `@kwivajs/core` config loader                                    | no settings package or model; app-declared only |
| Events                   | `@kwivajs/events` bus                                            | recent-events buffer                            |
| Health                   | kernel, server, database, manifest probes                        | one composed report                             |
| Audit                    | `@kwivajs/audit` log; Panel explorer                             | none                                            |
| Workflows                | `@kwivajs/workflows` runtime                                     | optional read-only view                         |

---

## 10. Extensibility

- Overrides: partial screen overrides, full component replacement, descriptor replacement by const reference.
- Render hooks: named slots (`resource.header.after`, `record.sidebar.before`, `dashboard.widget.after`) with typed props.
- Custom fields: `definePanelField` with renderer, cell renderer, validator and filter support.
- Custom tools: `definePanelTool` with ability and nav metadata.
- Themes: accent, radius, density, font, logo, mark, favicon, login screen — all through ui-kit tokens.
- Icons: Phosphor names resolved by the ui-kit registry; apps register additional names without importing the engine.
- i18n/RTL: locale switch, `Intl` formatting, logical CSS properties, message catalog.
- Escape hatches: custom components, scoped CSS, raw descriptor access.
- `PanelExtension` contract is V2. V1 supports overrides, render hooks, custom fields and tools only.

---

## 11. Generated / curated parity

Both modes use the same descriptor builders, field-kind map, relation adapters, view engines, security middleware, audit log, query contract and ui-kit components. Generated mode is not a separate CRUD implementation; curated mode is not a fork. This is a hard rule and test V-02 enforces it.

---

## 12. Feature inventory

### 12.1 Shell and navigation

- [ ] Inset sidebar with icon collapse, rail, mobile sheet [A4/B2]
- [ ] Grouped nav with collapsible children and active state [A4/B2]
- [ ] Workspace/tenant switcher [A4/D3]
- [ ] User menu with profile, theme, sign out [A4]
- [ ] Header with search, notifications, create, theme, user [A4/B2]
- [ ] Breadcrumbs and page title [A4/B2]
- [ ] Command palette [A4/D2]
- [ ] Shortcut sheet and sequence shortcuts [D2]
- [ ] Responsive drawer and stacked cards [A4/E3]
- [ ] Skip links and focus management [A4/E3]
- [ ] Panel-only chunk and stylesheet [B2/E2]
- [ ] Deep-linkable empty/loading/error/forbidden/not-found [A4]

### 12.2 Generated CRUD

- [ ] List/detail/create/edit/delete for every included model [B2/B3]
- [ ] All field kinds in cells and forms [B3]
- [ ] All relation kinds behind adapter checks [B3/C1]
- [ ] Enum, boolean, date and relation filters [B3]
- [ ] Search, sort, pagination, per-page [B3]
- [ ] Soft delete, trash, restore, purge [B3]
- [ ] Tenant scoping and bypass [B3]
- [ ] Policy scoping and limited meta [B3]
- [ ] Audit timeline and redaction [B3]
- [ ] CSV/JSON export with caps [B3/C3]
- [ ] Inline edit [C1]
- [ ] Bulk edit [C3]
- [ ] Optimistic mutations [B3]
- [ ] Prefetch on hover/focus [E2]

### 12.3 Curated resources

- [ ] `definePanel`, `definePanelResource`, `definePanelField` [C1]
- [ ] Resource lowering to screen descriptors [C1]
- [ ] Conditional field visibility [C1]
- [ ] Dependent selects [C1]
- [ ] Inline create for relations [C1]
- [ ] Relation managers [C1]
- [ ] Conflict policy: redirect/suppress/coexist [C1]
- [ ] Screen overrides [C1]
- [ ] Per-resource navigation metadata [C1]

### 12.4 Tables and views

- [ ] Typed columns, sort, pagination, selection [A3/C2]
- [ ] Column resize, reorder, pin, hide [A3/C2]
- [ ] Grouping and aggregates [A3/C2]
- [ ] Density switch [A3]
- [ ] Filter builder with AND/OR [A3/C2]
- [ ] Saved views (code + user) [C2]
- [ ] Lenses [C2]
- [ ] Table view [C2]
- [ ] Board view with WIP limits [C2]
- [ ] Timeline view [C2]
- [ ] Gallery view [C2]
- [ ] Split view [C2]
- [ ] Keyboard grid navigation [A3]
- [ ] Virtualization above threshold [A3]
- [ ] **No calendar view or calendar field** [global constraint]

### 12.5 Record experience

- [ ] Header with status, actions, prev/next, favorite [C4]
- [ ] Tabs and summary rail [C4]
- [ ] Inline edit [C4]
- [ ] Activity feed [C4]
- [ ] Comments and mentions [C4]
- [ ] Attachments and previews [C4]
- [ ] Revisions and diff [C4]
- [ ] Subscriptions/watch [C4]
- [ ] Share links [C4]
- [ ] Keyboard record navigation [C4]

### 12.6 Actions and workflows

- [ ] Row, bulk, global and header actions [C3]
- [ ] Modal form actions [C3]
- [ ] Confirmation and danger labels [C3]
- [ ] Sync and queued execution [C3]
- [ ] Progress and per-row results [C3]
- [ ] Undo where safe [C3]
- [ ] Dry-run preview [C3]
- [ ] Replay protection [C3]
- [ ] Queued reauthorization [C3]
- [ ] Action audit with redacted diffs [C3]
- [ ] Workflow/approval actions [Later]

### 12.7 Imports and exports

- [ ] Import definition and wizard [C3]
- [ ] CSV/JSON upload [C3]
- [ ] Column mapping and preview [C3]
- [ ] Validation and dry run [C3]
- [ ] Chunked jobs and progress [C3]
- [ ] Error report CSV [C3]
- [ ] Idempotency keys [C3]
- [ ] Export definition and dialog [C3]
- [ ] CSV/JSON export [C3]
- [ ] Async large export [C3]
- [ ] Redaction and caps [C3]
- [ ] Signed download [C3]
- [ ] XLSX/PDF [Later]

### 12.8 Dashboards and analytics

- [ ] Metric engine: count, sum, avg, min, max, ratio, distinct [D1]
- [ ] Date ranges and comparison [D1]
- [ ] Stat cards with sparkline and trend [D1]
- [ ] 15 chart types [A5/D1]
- [ ] Chart drill-down [D1]
- [ ] Widget grid with drag/resize [D1]
- [ ] Saved dashboards [D1]
- [ ] Per-panel dashboard [D1]
- [ ] Caching and invalidation [D1]
- [ ] Accessible chart fallback [A5]
- [ ] Chart export PNG/SVG/CSV [A5]

### 12.9 Search, commands, notifications

- [ ] Global search with ranking [D2]
- [ ] Scoped search [D2]
- [ ] Recents and suggestions [D2]
- [ ] Command palette entries [D2]
- [ ] Shortcut registry and conflicts [D2]
- [ ] Notification center [D2]
- [ ] Toast, database, mail, broadcast channels [D2]
- [ ] Notification preferences and digest [D2]
- [ ] Mention notifications [D2]
- [ ] Grouping and snooze [Later]

### 12.10 Operations

- [ ] Queue screen [D3]
- [ ] Schedule screen [D3]
- [ ] Users screen [D3]
- [ ] Sessions screen [D3]
- [ ] Impersonation [D3]
- [ ] Tenants screen [D3]
- [ ] Storage screen [D3]
- [ ] Search screen [D3]
- [ ] MCP screen [D3]
- [ ] Settings screen [D3]
- [ ] Events screen [D3]
- [ ] Health screen [D3]
- [ ] Audit explorer [D3]
- [ ] Capability badges [D3]
- [ ] `panel:doctor` [D3]

### 12.11 Customization and ecosystem

- [ ] Theme presets and branding [E1]
- [ ] Density and radius presets [E1]
- [ ] Navigation overrides [E1]
- [ ] Render hooks [E1]
- [ ] Custom fields [E1]
- [ ] Custom tools [E1]
- [ ] Extension contract [V2]
- [ ] i18n and RTL [E1]
- [ ] Example app [E1]
- [ ] Nexora parity gallery [E1]
- [ ] Generator snapshots [E1]

### 12.12 Quality and delivery

- [ ] Performance budgets [E2]
- [ ] Bundle scans [E2]
- [ ] Provider parity tests [E2]
- [ ] axe and keyboard audits [E3]
- [ ] Visual regression [E3]
- [ ] Docs and ADRs [E3]
- [ ] Changesets and release notes [E3]

---

## 13. Waves

### Phase 0 — Framework prerequisites

These land before Panel code and are owned by the existing packages.

**P0.1 — Gate coverage for `.tsx`.** Extend `engine-imports.test.ts` and `size-budget.test.ts` to `.tsx`/`.jsx`; add `ui-kit` and `panel` to `browser-imports.test.ts`. Exit: the full gate is green on the pre-Panel tree.

**P0.2 — REST query contract and typed auto-REST.** `parseRestQuery`/`applyRestQuery` in `@kwivajs/data`, model-IR Standard Schema contracts, auto-REST and boot controllers in `route-tree.gen.ts`, shared controller assembly between boot and codegen, `route:list` parity. Exit: `client.Post.list({ query: { sort: "-createdAt" } })` typechecks and runs; filters round-trip.

**P0.3 — One `panel` discovery kind.** Add the recursive kind, accept predicate, one additive array and module mirroring in `@kwivajs/core`; add `PanelUnit` types in `@kwivajs/panel`. Exit: global and module Panel descriptors discover identically in boot and CLI.

**P0.4 — Reference lock.** Pin Base UI, shadcn registry revision, Phosphor, Recharts, TanStack Table and Tailwind versions; extract the parity contract and the deviation register. Exit: `docs/features/ui-kit.md` §2.4 is approved and reproducible.

### Phase A — Design system (owned by `@kwivajs/ui-kit`, see `docs/features/ui-kit.md`)

**A1 — Design lock and tokens.** Nexora audit, token contract, theme provider, dark mode, density, accent presets, high contrast, RTL scaffolding, CSS build, gallery shell. Exit: token snapshot, no FOUC, theme/density switch, RTL smoke, gallery boots.

**A2 — shadcn component source and forms.** Compile shadcn components into ui-kit over Base UI, swap all icons to Phosphor, implement the field system and validation display, unsaved guard and autosave indicator. Exit: component tests, axe, keyboard, no bare engine import, visual snapshots.

**A3 — Data display.** TanStack Table wrapper, virtualization, column manager, filter builder, pagination, selection, grouping, aggregates, board, timeline, gallery, split. **No calendar engine.** Exit: 10k-row performance, keyboard grid, a11y.

**A4 — Shell and feedback.** App shell, sidebar, topbar, page header, breadcrumbs, settings layout, shadcn Command palette, notification center, switchers, toasts, banners, dialogs, sheets, drawers, skip links. Exit: shell keyboard flow, focus management, responsive layout.

**A5 — Charts and stats.** Recharts wrapper, 15 chart types, stat cards, sparklines, gauges, funnels, heatmaps, accessible fallback, export. Exit: lazy chart chunk, visual snapshots, a11y.

### Phase B — Panel core

**B1 — Contracts, manifest, generators.** 18 factories, 18 generators, descriptor tags, manifest v1, validation, merge, dedupe, internal units, graph/barrel baselines. Exit: deterministic manifest, factory/generator parity, one discovery kind.

**B2 — Boot, shell, generated slice.** Config validation, page codegen into `src/.kwiva/pages/panel/`, panel layout, boot seam, controller, shell parity, one-model CRUD through the typed REST client, chunk isolation. Exit: `kwiva dev` serves `/panel`, one CRUD roundtrip through `client`.

**B3 — Generated CRUD depth and security.** All fields/relations, filters/sort/search/trash wired to the P0.2 query contract, field policy, tenant/policy/audit, export, tests. Exit: security matrix green.

### Phase C — Resource experience

**C1 — Curated resources and relations.** Panel/resource/field/relation-manager, lowering, conditional fields, dependent selects, inline create, relation abilities, conflict policy, overrides. Exit: curated CRUD with relations.

**C2 — Views, lenses, saved views.** Table/board/timeline/gallery/split, lens descriptors, saved views, column prefs, grouping, aggregates. Exit: view switching and safe queries.

**C3 — Actions, imports, exports.** Row/bulk/global/modal actions, queued, replay, undo, progress, import wizard, async export, redaction. Exit: bulk action + import + export E2E.

**C4 — Record experience.** Detail layout, tabs, rail, inline edit, activity, comments, attachments, revisions, subscriptions, shares, keyboard. Exit: record page feature-complete.

### Phase D — Analytics and operations

**D1 — Dashboards and metrics.** Metric engine, stat/chart/widget, grid, date ranges, comparison, drill-down, caching, saved dashboards. Exit: dashboard E2E, metric abilities, cache invalidation.

**D2 — Search, commands, notifications.** Global search, scopes, recents, palette, shortcuts, notification center, channels, preferences, digest. Exit: `⌘K` flow, shortcuts, notification fanout.

**D3 — Operations and adapters.** Queue, schedule, users, sessions, tenants, storage, search, MCP, settings, events, health, audit explorer, diagnostics. Exit: adapter contract tests, capability badges, no provider APIs.

### Phase E — Ecosystem and polish

**E1 — Customization, extensions, i18n.** Overrides, render hooks, custom fields/tools, extension contract, themes, branding, i18n/RTL, examples, Nexora parity gallery. Exit: example app, extension sample, locale switch, parity review.

**E2 — Deployment parity and performance.** Codegen parity, asset manifest, Neon/Cloudflare injection, bundle scans, budgets, cold start, caching, preload. Exit: local/Functions/Worker smoke, parity tests, budgets.

**E3 — Accessibility, visual QA, docs, release.** WCAG 2.2 AA audit, keyboard, screen reader, forced colors, reduced motion, visual regression, docs, changesets, CI. Exit: all gates green, release notes.

---

## 14. Verification

### 14.1 Gates

| Gate                        | Required change                                                                                                                                                                                                                                   |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `engine-imports.test.ts`    | Extend to `.tsx`. Add `@base-ui/react`, shadcn-generated source, Phosphor, Tailwind (build only), React/React DOM, TanStack Table, TanStack Virtual, dnd-kit, Recharts, cmdk and motion as `packages/ui-kit` owners. Panel imports none directly. |
| `graph.test.ts`             | Acyclic; core zero `@kwivajs/*`; `@kwivajs/ui-kit` has no `@kwivajs/*` deps; no `ui → ui-kit` edge; `cms → panel, ui-kit`; no unused runtime deps; `KNOWN_UNUSED` only shrinks                                                                    |
| `barrel-surface.test.ts`    | Additive-only; new subpaths deliberate; no removals; snapshot regenerated                                                                                                                                                                         |
| `size-budget.test.ts`       | Extend to `.tsx`; ≤400-line files, ≤80-line non-test functions; baseline only shrinks                                                                                                                                                             |
| `folder-convention.test.ts` | Every domain folder under `packages/{ui-kit,panel}/src` has `index.ts`                                                                                                                                                                            |
| `browser-imports.test.ts`   | Add `ui-kit` and `panel`; Panel root imports no `@kwivajs/core` server barrel                                                                                                                                                                     |
| `definex-surface.test.ts`   | Add the 18 `definePanel*` factories to `scripts/definex-allowlist.ts`; ui-kit exports no `defineX`                                                                                                                                                |
| `bundle-split.test.ts`      | Panel pages are lazy chunks; no server specifier reaches the client; asset manifest maps the panel entry                                                                                                                                          |
| `panel-budgets.test.ts`     | New — §14.3 budgets                                                                                                                                                                                                                               |

### 14.2 Test matrix

| Area          | Unit                | Integration        | E2E                          | Gate          |
| ------------- | ------------------- | ------------------ | ---------------------------- | ------------- |
| Tokens/themes | Token contract      | Theme switch       | Visual                       | Snapshot      |
| Primitives    | Variants, ARIA      | Composition        | Keyboard                     | axe           |
| Forms         | Validation, mapping | Submit flows       | Create/edit                  | E2E           |
| Table         | Sort/filter/group   | Query contract     | 10k rows                     | Perf          |
| Views         | View descriptors    | Switching          | Board/timeline/gallery/split | E2E           |
| Manifest      | Determinism         | Boot               | Parity                       | Functionality |
| Resources     | Lowering            | Curated CRUD       | CRUD                         | Integration   |
| Security      | Abilities           | Deny/allow         | Unprivileged                 | E2E           |
| Audit         | Redaction, diff     | Audit sink writes  | Audit explorer               | Integration   |
| Actions       | Ability checks      | Queue + replay     | Bulk action                  | E2E           |
| Import        | Row validation      | Chunked job        | Wizard flow                  | E2E           |
| Export        | Redaction, caps     | Async job          | Signed download              | E2E           |
| Metrics       | Aggregation types   | Cache invalidation | Dashboard                    | Integration   |
| Search        | Ranking, scopes     | Provider fallback  | `⌘K` flow                    | E2E           |
| Notifications | Channel fanout      | Preference gating  | Center + toast               | Integration   |
| Ops screens   | Adapter shape       | Adapter contract   | Capability badges            | Contract      |
| Deployment    | —                   | Codegen parity     | Local/Functions/Worker       | Smoke         |

### 14.3 Performance budgets

| Surface                                                    | Budget              |
| ---------------------------------------------------------- | ------------------- |
| Panel shell chunk (gzip; sidebar + header + command shell) | ≤ 120 KB            |
| First list route JS (shell + table, gzip)                  | ≤ 220 KB            |
| Panel CSS (gzip)                                           | ≤ 30 KB             |
| Charts chunk (gzip, lazy)                                  | ≤ 90 KB             |
| Table with 1k rows, first paint                            | ≤ 400 ms            |
| Table with 10k rows, scroll                                | ≥ 50 fps            |
| Command palette open                                       | ≤ 80 ms             |
| Board drag commit                                          | ≤ 100 ms optimistic |
| Dashboard with 8 widgets                                   | ≤ 1.2 s warm        |
| Route transition (cached)                                  | ≤ 150 ms            |

Regression beyond 10% fails the gate.

### 14.4 Verification register

| ID   | Claim                                                                | Evidence                         |
| ---- | -------------------------------------------------------------------- | -------------------------------- |
| V-01 | `enabled: false` produces no routes, assets, chunks or RPC           | build-output assertion           |
| V-02 | Generated and curated modes share lowering, security, audit          | parity test over identical model |
| V-03 | Manifest is deterministic across runs and machines                   | double-build hash compare        |
| V-04 | Every field kind round-trips through cell + form + filter            | table-driven test                |
| V-05 | Every relation kind degrades safely when unsupported                 | adapter matrix test              |
| V-06 | Tenant filter cannot be overridden by client                         | crafted-request test             |
| V-07 | Field-level abilities enforced server-side                           | deny-path test                   |
| V-08 | Queued action re-checks ability at execution                         | revoke-between test              |
| V-09 | Export never emits guarded fields                                    | redaction fixture test           |
| V-10 | Import is idempotent under retry                                     | duplicate-key test               |
| V-11 | Metric endpoint rejects non-typed aggregation                        | fuzz test                        |
| V-12 | Lens/filter inputs cannot produce raw SQL                            | injection corpus test            |
| V-13 | Every chart has an accessible data table                             | DOM assertion                    |
| V-14 | Every interactive component is keyboard reachable                    | axe + tab-order test             |
| V-15 | Density, accent, radius, dark mode resolve from tokens               | visual snapshot set              |
| V-16 | RTL layout mirrors logical properties                                | visual snapshot set              |
| V-17 | No engine is imported outside its owning package                     | `engine-imports.test.ts`         |
| V-18 | Panel chunk loads only when the panel route is hit                   | network assertion                |
| V-19 | Ops adapters work with no optional service installed                 | capability badge test            |
| V-20 | Gallery renders every component in every state                       | gallery smoke test               |
| V-21 | No calendar engine, view, route, field or nav item exists            | dependency + route scan          |
| V-22 | Every reference surface passes the parity gallery                    | screen-by-screen gallery review  |
| V-23 | No CRM demo route, entity or screen is reproduced                    | route + source scan              |
| V-24 | Auto-REST and boot controllers appear in route-tree and `route:list` | codegen/boot parity test         |
| V-25 | Field policy filters reads and writes                                | deny-path test                   |
| V-26 | Module-scoped Panel descriptor keys never collide                    | two-module fixture               |
| V-27 | `panel:install` is idempotent and `panel:doctor` detects drift       | migration rerun test             |
| V-28 | ui-kit has no `@kwivajs/*` dependency and no `ui → ui-kit` edge      | package.json assertion           |
| V-29 | Auth patterns render and `@kwivajs/auth` owns their wiring           | integration test                 |

### 14.5 Evidence artifacts

Committed per release under `test/evidence/panel/`: token snapshot JSON + CSS diff, manifest hash + descriptor counts, bundle report, axe report per route, visual snapshot manifest, deployment smoke logs.

---

## 15. ADR register

Slots are allocated by `ADR-0025`. Panel owns **ADR-0066–ADR-0079** (the former Studio and Admin blocks, merged because both plans are superseded). Design-system decisions are owned by `@kwivajs/ui-kit` under **ADR-0120–ADR-0131**; see `docs/features/ui-kit.md`.

| ADR      | Title                                 | Decision                                                                                                                                 |
| -------- | ------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| ADR-0066 | Panel supersedes Studio/Admin         | One `@kwivajs/panel` package; no compatibility shims                                                                                     |
| ADR-0067 | One package, one route tree           | One manifest, one shell, one base path per panel                                                                                         |
| ADR-0068 | Mode and conflict policy              | `generated`, `curated`, `hybrid` (default) with curated-wins-redirect                                                                    |
| ADR-0069 | 18 `definePanel*` factories           | `defineX` + `make:` parity; `definePanelScreen` dropped                                                                                  |
| ADR-0070 | `PanelManifest` v1                    | Additive-only, deterministic, data-only                                                                                                  |
| ADR-0071 | One lowering pipeline                 | Generated, curated and hybrid modes share descriptors, adapters, security, audit                                                         |
| ADR-0072 | REST query contract extension         | Additive `parseRestQuery` in `@kwivajs/data`; array response preserved                                                                   |
| ADR-0073 | Panel RPC surface                     | Non-CRUD operations under `{base}/_rpc`; no second CRUD API                                                                              |
| ADR-0074 | Security model                        | Ability ladder, server-injected tenant scope, audited bypass/impersonation                                                               |
| ADR-0075 | Typed metrics and import/export jobs  | No raw SQL; queued, chunked, idempotent, redacted jobs                                                                                   |
| ADR-0076 | Collaboration pack ships in V1        | Comments, attachments, subscriptions, shares, imports and exports are implemented in V1; table installation is selected by feature flags |
| ADR-0077 | App-local ops screens                 | Queue, schedule, users, sessions, tenants, storage, search, MCP, settings, events, health                                                |
| ADR-0078 | Provider adapters are config-selected | Drivers named in `src/config/*.ts`; internal `createX` installers, never `defineX`                                                       |
| ADR-0079 | Deployment parity and lazy assets     | Identical generated source in Bun, Neon Functions and Cloudflare Workers; code-split panel chunk                                         |

Each ADR follows the repo format: Context, Decision, Consequences, Alternatives considered, links to gates and verification IDs.

---

## 16. Risks

| #   | Risk                                  | Impact                  | Mitigation                                                  |
| --- | ------------------------------------- | ----------------------- | ----------------------------------------------------------- |
| R1  | ui-kit becomes a second framework     | Duplicated abstractions | Presentation-only; no `@kwivajs/*` deps; graph gate         |
| R2  | 18 factories are hard to learn        | Onboarding cost         | Generator-first with working examples, gallery, example app |
| R3  | Generated and curated modes diverge   | Two bug surfaces        | One lowering pipeline; V-02 is a hard gate                  |
| R4  | Table engine bloats every page        | Slow first paint        | Subpath, opt-in virtualization, budget gate                 |
| R5  | Charts bloat the entry chunk          | Slow first paint        | Lazy chunk, `ChartContainer` only entry, budget gate        |
| R6  | Manifest grows with many models       | Build time              | Descriptor pruning by permission and feature flags          |
| R7  | Tenant leakage through filters/lenses | Security incident       | Server injection, client overrides discarded, V-12          |
| R8  | Field abilities bypassed via REST     | Data exposure           | Enforcement in the shared data path, V-07                   |
| R9  | Queued actions after revocation       | Privilege escalation    | Re-check at execution, V-08                                 |
| R10 | Partial import writes                 | Corrupt state           | Chunked transactions, idempotency, dry run, error CSV       |
| R11 | Ops adapters assume optional services | Broken screens          | Capability detection, badges, V-19                          |
| R12 | Accessibility deferred                | Rework, exclusion       | axe in CI from A2, V-13/V-14                                |
| R13 | Drift from Nexora reference           | Inconsistent feel       | Gallery parity review, token snapshot                       |
| R14 | ADR numbering collision               | Rework                  | ADR-0025 registry amended atomically                        |
| R15 | Deployment parity gaps                | Prod-only failures      | Codegen parity tests, E2 smoke on three targets             |
| R16 | Panel/CMS surface overlap             | Confusion               | CMS depends on Panel, adds authoring only                   |
| R17 | Over-customization via render hooks   | Unmaintainable apps     | Typed, named, documented slots                              |
| R18 | V1 scope creep                        | Slipped release         | Workflow/approval, XLSX/PDF, calendar explicitly deferred   |

---

## 17. Open decisions

Resolved in this plan:

- One package replaces Studio and Admin; no shims.
- Base UI is the only primitive engine; shadcn source and Phosphor icons are the agreed substitutions for the reference's lucide icons.
- Calendar is out of scope everywhere; the date-range trigger keeps the reference shape with a non-calendar popover.
- Provider adapters stay config-selected, never `defineX`.
- ADR block is ADR-0066–ADR-0079 via an amendment to ADR-0025.
- Collaboration, imports and exports ship in V1; `kwiva panel:install --features=...` selects which internal tables to create.
- One `panel` unit kind replaces 18 core unit kinds; module mirroring comes from ADR-0108.
- `@kwivajs/ui-kit` has no `@kwivajs/*` dependency and `@kwivajs/ui` does not depend on it.

Still open, to be settled in the named wave:

| #   | Decision                                       | Wave | Recommendation                                             |
| --- | ---------------------------------------------- | ---- | ---------------------------------------------------------- |
| D1  | Subpath for ops screens (`@kwivajs/panel/ops`) | B1   | Resolved: internal lazy subpath, no second entry point     |
| D2  | Global vs opt-in `parseRestQuery` extension    | P0.2 | Resolved: global additive export with a compatibility note |
| D3  | Migration authorship                           | B3   | `@kwivajs/data` migration runner, no raw SQL               |
| D4  | Search fallback when `search` config is absent | P0.2 | Resolved: ILIKE fallback in `@kwivajs/data`                |
| D5  | i18n depth in V1                               | E1   | Ship `en`, scaffold RTL now                                |
| D6  | Parity gallery as diff vs checklist            | E1   | Both                                                       |
| D7  | `PanelExtension` contract                      | V2   | Defer; V1 uses hooks and custom fields                     |
| D8  | Multiple panels per app                        | B1   | Resolved: one route tree with N panels                     |

---

## 18. Definition of done

### 18.1 Per construct

1. Factory with a typed options interface.
2. Descriptor type exported from the manifest contract.
3. `make:` generator whose template calls the factory, with a snapshot test.
4. Validation with actionable errors.
5. Lowering to screen/route/query plan.
6. Ability checks at documented enforcement points.
7. Audit event where the construct mutates or reads sensitive data.
8. Additive barrel export and baseline update.
9. Docs section in `docs/framework/07-feature-catalog.md` and example app entry.
10. Unit, integration and one E2E path where user-visible.

### 18.2 Per wave

Every deliverable exists; every exit criterion is demonstrated by a named test or artifact; `bun run ci` is green; `bun test test/functionality/ --path-ignore-patterns="archive"` is green; no gate baseline widened; evidence artifacts committed where named; docs updated in the same change.

### 18.3 Release gate

18 factories and generators, V-02 parity, V-06–V-09/V-12 security, five views and 15 chart types, 12 ops screens with capability badges, axe with zero serious/critical, budgets met, local/Functions/Worker smoke green, gallery complete, docs and ADRs complete, changesets and release notes written.

---

## 19. Doc and gate update checklist

| File                                                                                                                  | Change                                                                                                                            |
| --------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| `docs/features/panel.md`                                                                                              | This canonical plan                                                                                                               |
| `docs/features/ui-kit.md`                                                                                             | Canonical design-system and reference-parity plan                                                                                 |
| `docs/features/studio.md`, `docs/features/admin.md`                                                                   | Superseded banners pointing here                                                                                                  |
| `docs/features/cms.md`, `docs/features/cloud.md`, `docs/features/ai-builder.md`                                       | Depend on `@kwivajs/panel`, `@kwivajs/data` search, and generated page paths                                                      |
| `docs/framework/03-architecture-overview.md`, `04-stack-decision.md`, `05-responsibility-matrix.md`, `10-database.md` | Remove the demoted `@kwivajs/search` package from forward-looking docs                                                            |
| `docs/framework/06-package-map.md`                                                                                    | Add `ui-kit`, `panel`; no ui-kit deps; remove Studio/Admin                                                                        |
| `docs/framework/07-feature-catalog.md`                                                                                | Keep the 18 `definePanel*` factories; add the CLI commands                                                                        |
| `docs/framework/09-client.md`, `11-server.md`, `12-ui.md`                                                             | REST query contract, typed auto-REST, Panel pages as ordinary pages                                                               |
| `docs/framework/project-structure.md`                                                                                 | Add `src/app/panel/**`, `src/config/panel.ts`, `src/.kwiva/pages/panel/**`, panel layout                                          |
| `docs/framework/cli-reference.md`, `api-reference.md`                                                                 | Add `panel:*`, `ui:*`, the 18 factories and reproduced via `bun run api:reference`                                                |
| `docs/framework/README.md`                                                                                            | Point ADR blocks to ADR-0025 as amended                                                                                           |
| `docs/framework/adr/ADR-0025-adr-numbering-registry.md`                                                               | Merge Studio/Admin blocks into Panel, add ui-kit block; first free is ADR-0142                                                    |
| `AGENTS.md`                                                                                                           | Milestone and hard-rule wording for Panel/UI kit                                                                                  |
| `scripts/definex-allowlist.ts`                                                                                        | Add all 18 `definePanel*` factories                                                                                               |
| `test/functionality/engine-imports.test.ts`                                                                           | Extend to `.tsx`; Base UI, Phosphor, Tailwind, React, TanStack Table/Virtual, dnd-kit, Recharts, cmdk, motion → `packages/ui-kit` |
| `test/functionality/graph.test.ts`                                                                                    | New packages/edges; `KNOWN_UNUSED` may only shrink                                                                                |
| `test/functionality/barrel-surface.test.ts`                                                                           | New subpaths, additive only; regenerate snapshot with `KWIVA_UPDATE_BASELINES=1`                                                  |
| `test/functionality/size-budget.test.ts`, `folder-convention.test.ts`                                                 | Extend `.tsx`; generate baselines for new packages                                                                                |
| `test/functionality/browser-imports.test.ts`, `definex-surface.test.ts`, `bundle-split.test.ts`                       | Add ui-kit/panel and assert the new contracts                                                                                     |
| `test/functionality/panel-budgets.test.ts`, `ui-kit-gallery.test.ts`                                                  | New budget and parity gates                                                                                                       |

Verification after doc-only changes:

```bash
git diff --check -- docs/features docs/framework
```
