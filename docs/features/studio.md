# Kwiva Studio — comprehensive implementation plan

**Status:** Proposed · **Date:** 2026-11-18 · **Target milestone:** M12 (derivation — Studio and ui-kit)
**Owner:** framework maintainers · **Plan type:** feature and implementation plan

This plan turns the archived Studio and UI-library sketches into a buildable,
local-and-cloud implementation. It is deliberately maximal: every feature belongs
to a wave and a tier so maintainers can cut scope without changing architecture.

---

## 0. Reading order

Read these before touching code:

| Document                                                   | Why                                                                         |
| ---------------------------------------------------------- | --------------------------------------------------------------------------- |
| `archive/docs/framework/platform/04-studio.md`             | Original Studio guarantees, routes, enable shape, built-in screens.         |
| `archive/docs/framework/frontend/04-ui-library.md`         | Original `@kwiva/ui-kit` layering, DataTable, Form, a11y/i18n, Preact note. |
| `docs/framework/adr/ADR-0009-definex-surface-covenant.md`  | `defineX`, engine seals, acyclic graph — the non-negotiable surface rules.  |
| `docs/framework/adr/ADR-0013-convention-based-assembly.md` | Discovery and config-section conventions.                                   |
| `docs/framework/adr/ADR-0014-file-based-routes.md`         | Route derivation and explicit additive page paths.                          |
| `docs/framework/adr/ADR-0024-shared-boot-seam.md`          | Where dev, tests, and cloud providers must share boot orchestration.        |
| `docs/framework/project-structure.md`                      | Default folders that generators must match.                                 |
| `docs/framework/06-package-map.md`                         | Package surface and dependency edges to update.                             |
| `docs/framework/07-feature-catalog.md`                     | Factory catalog to update.                                                  |
| `docs/integrations/neon.md`                                | Functions runtime and `Bun.build({ files })` generated-manifest pattern.    |
| `docs/integrations/cloudflare.md`                          | Workers runtime, Static Assets, and the same manifest pattern.              |
| `docs/r1-r2-r3.md`                                         | Current gates, baselines, changesets, and execution status.                 |

Repo rules from `AGENTS.md` still win: app code imports only `@kwiva/*`, each engine
lives in one wrapper package, the package graph is acyclic, every app-facing construct
is a `defineX` with a `make:` generator, and the model IR is frozen additive-only.

---

## 1. Objective

Build **Kwiva Studio**: a generated operations UI that is available in every Kwiva
app, runs unchanged on Bun locally and on Neon Functions or Cloudflare Workers in
the cloud, and derives its CRUD surface from the frozen model IR.

Studio is **not** a visual page builder. It is a schema-derived admin/ops UI with
code-level override points. The product promise is:

1. **Zero-code CRUD** for every model whose routes are enabled.
2. **No authorization bypass** — policies, gates, tenant scoping, and soft-delete
   semantics apply to Studio exactly as they apply to the public app.
3. **No drift** — model changes flow into Studio through generated manifests at
   dev/build time, not hand-maintained screen copies.
4. **One app in every runtime** — local discovery and cloud bundles use the same
   generated Studio artifacts, so there is no separate cloud-only admin app.
5. **Brandable but replaceable** — the default look comes from `@kwiva/ui-kit`;
   apps can override one field, one action, one screen, or the whole shell.

---

## 2. Current-state findings

These are facts about the repository at plan time, not assumptions.

- There is **no active `@kwiva/studio` or `@kwiva/ui-kit` package**. Both exist only
  as archived specs. M12 is deferred in `docs/phases/00-master-plan.md`.
- Accepted ADRs end at **ADR-0024**. The Neon and Cloudflare plans reserve
  **ADR-0025–ADR-0037**. New Studio ADRs should start at **ADR-0038** unless S0
  explicitly renumbers the provider reservations.
- The frozen IR is available through `@kwiva/core`:
  `ModelDefinition`, `MODEL_IR_VERSION`, `FieldDefinition` (13 field kinds),
  `RelationDefinition` (9 relation kinds), `IndexDefinition`, `HookDefinition`,
  `ScopeDefinition`, and `ModelOptions` (`softDelete`, `audit`, `tenantField`,
  `permission`, `fillable`, `guarded`, `hidden`, `visible`, `computed`, `routes`,
  `search`). **Do not change their core shape.**
- `ModelOptions.audit` means injected `createdBy`/`updatedBy` columns. It does
  **not** provide a full change-history table; Studio must add one additively.
- Generated REST routes already exist at `/api/{pluralized-model-name}` with list,
  get, create, update, delete. `parsePagination` only understands `page` and
  `perPage`; there are no filters, search, sort, trash, or envelope params yet.
- `@kwiva/client` already supplies `useList`, `useResource`, `useMutation`,
  `useForm`, `useUpload`, query invalidation, prefetching, and the typed client.
- `@kwiva/ui` already owns `definePage`, layouts, SSR, hydration, and `hydrateApp`.
- `@kwiva/auth` already supplies `can`, `cannot`, `authorize`, `authorizeGate`,
  `whereCan`, `definePolicy`, `defineGate`, sessions, users, and client ability
  hooks. User/session stores are adapter-shaped; durable storage is app-provided.
- `@kwiva/testing/boot` is the shared dev/test boot seam (ADR-0024). Provider plans
  expect to extend it with a generated manifest option; Studio must use that seam
  rather than inventing a second boot path.
- Both cloud plans inject `src/.kwiva/generated-manifest.ts` through
  `Bun.build({ files })` and forbid runtime disk discovery, `bun` imports, and
  secrets in bundles.
- The engine-seal gate currently assigns `react`/`react-dom` to
  `packages/ui`, `packages/client`, and `packages/auth`. New UI engines must be
  added to this gate with a single owner.
- Barrel-surface, size-budget, graph, and folder-convention gates all use committed
  baselines that may only shrink or grow additively where the gate allows it.

---

## 3. Target product

### 3.1 Product shape

- **One SSR shell** mounted at `/studio` with concrete generated child pages:
  - `/studio`
  - `/studio/{model}`
  - `/studio/{model}/new`
  - `/studio/{model}/:id`
  - `/studio/{model}/:id/edit`
  - `/studio/ops/{queue|schedule|users|sessions|tenants|audit|storage|search|mcp|settings|events|health}`
- **Generated-only screens** from the model IR. Overrides are code, not a drag-and-drop
  builder.
- **Separate Studio client chunk** loaded only for `/studio/**` so public pages do not
  pay for DataTable, forms, or UI-kit code.
- **No separate admin app.** The same `defineApp` tree serves the app and Studio.
- **Same manifest locally and in cloud.** Dev generates it from disk; cloud builds
  inject the generated source into the bundle.

### 3.2 Feature tiers

| Tier      | Meaning                                        | Examples                                                                                                                                                                        |
| --------- | ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **V1**    | Required for first release                     | Shell, CRUD, filters/search/sort/pagination, policies, tenancy, soft delete, dashboard, audit, queue, schedule, settings, customization factories, local + both cloud runtimes. |
| **V1.x**  | Same architecture, additive packages/adapters  | Users/sessions management, tenants, storage browser, search console, MCP catalog, events viewer, impersonation, saved views server persistence.                                 |
| **Later** | Explicitly opt-in or dependent on future seams | Preact mode, raw SQL console, workflow designer, external i18n/v1 catalog sync, advanced row-level policy scoping.                                                              |

"Include as much as possible" is interpreted as: design for the full inventory now,
ship V1 and V1.x in contiguous waves, and leave Later features behind explicit
adapters so they do not distort V1.

### 3.3 Non-goals

- No Retool-style visual builder or runtime layout editor.
- No model-IR breaking changes and no `model-ir.json` replacement.
- No direct Elysia, Eden, TanStack Query, Kysely, PGLite, Bun.SQL, evlog, Keyv,
  files-sdk, `@modelcontextprotocol/server`, Base UI, or Tailwind imports outside
  their owner package.
- No Bun runtime imports in browser code or cloud server bundles.
- No runtime disk discovery in cloud.
- No secrets, connection strings, or credentials in generated manifests.
- No SQL console by default; if added later it is opt-in, audited, and read-only first.
- No replacement for `kwiva db:browse`; that remains a dev-time data browser.

---

## 4. Architecture

### 4.1 Package graph

Add two packages and keep the graph acyclic:

```text
@kwiva/core                         (unchanged root; additive opaque unit seams only)
   ↑
@kwiva/client ──────────────┐
   ↑                        │
@kwiva/ui ──────────┐       │
   ↑                │       │
@kwiva/ui-kit       │       │        ← NEW: Base UI + Tailwind owner
   ↑                │       │
@kwiva/studio ──────┴───────┘        ← NEW: generated ops UI
   ↑        ↑        ↑       ↑
@kwiva/testing   @kwiva/cli   provider build packages
   ↑
@kwiva/cli
```

Proposed dependency fields:

| Package           | Runtime dependencies                                                                                   | Notes                                                                                                                                 |
| ----------------- | ------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------- |
| `@kwiva/ui-kit`   | `core`, `ui`, `client`, `auth`; peer `react`, `react-dom`; owns Base UI + Tailwind                     | Must not depend on `data` or `studio`. Generic table/form props are declared locally and adapted by Studio.                           |
| `@kwiva/studio`   | `core`, `ui`, `ui-kit`, `client`, `auth`, `data`, `http`, `events`, `jobs`, `search`, `storage`, `mcp` | Must not depend on `cli`, `testing`, or provider packages.                                                                            |
| `@kwiva/testing`  | add `studio`                                                                                           | Uses `@kwiva/studio/server` in the shared boot seam when a `studio` config section exists.                                            |
| `@kwiva/cli`      | add `studio`, `ui-kit`                                                                                 | Owns `kwiva make:studio-*`, manifest/page generation, Studio asset build, and doctor checks.                                          |
| provider packages | no direct Studio engine dependency                                                                     | `@kwiva/neon/build` and `@kwiva/cloudflare/build` call the same generated-manifest helpers and asset manifest emitted by CLI/codegen. |

Adding Studio unit kinds to `@kwiva/core` is additive and engine-free: they are
opaque seams like `PageDefinition`, not imports of `@kwiva/studio`.

### 4.2 Public subpaths

| Subpath                  | Runtime       | Exports                                                                                                              | Rule                                                                                            |
| ------------------------ | ------------- | -------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| `@kwiva/studio`          | browser + SSR | `defineStudioScreen`, `defineStudioAction`, `defineStudioWidget`, `StudioShell`, `CrudPage`, resource helpers, types | Browser-safe. No `node:*`, no `bun`, no DB, no secrets.                                         |
| `@kwiva/studio/manifest` | both          | `StudioManifest`, descriptor builders, merge/dedupe helpers, validation for generated source                         | Pure and deterministic. No React-only types in server-critical paths.                           |
| `@kwiva/studio/server`   | server only   | `createStudioController`, `registerStudioPages`, config validation, adapter interfaces, audit sink                   | May use `@kwiva/http`, `@kwiva/data`, auth, jobs, search, storage, mcp. No Bun-specific import. |
| `@kwiva/ui-kit`          | browser + SSR | tokens, primitives, components, patterns                                                                             | Owns Base UI/Tailwind engines.                                                                  |
| `@kwiva/ui-kit/build`    | build-time    | CSS compile helper and asset descriptor used by CLI/providers                                                        | Owns Tailwind scanner/compiler. No Studio imports.                                              |

Do not put server-only code in `@kwiva/studio` or browser components in
`@kwiva/studio/server`; the barrel-surface gate will snapshot all entry points.

### 4.3 Generated artifacts

Codegen writes deterministic, sorted, reviewable modules under `src/.kwiva/`:

```text
src/.kwiva/types/studio.manifest.gen.ts       # browser-safe descriptors + imports of overrides
src/.kwiva/types/studio.server.gen.ts         # server-only actions/adapters/audit hooks
src/.kwiva/types/studio-pages.gen.ts          # concrete definePage additive pages
src/.kwiva/types/studio.assets.gen.ts         # hashed asset URLs/stylesheets
src/.kwiva/entry.studio.tsx                   # separate Studio hydration entry
src/.kwiva/dist/studio.js                     # dev client chunk
src/.kwiva/dist/studio.css                    # Tailwind output from ui-kit/build
```

Rules:

- Generated source contains **no timestamp** and no absolute local paths in
  shipped output; sorting and stable IDs make it diffable.
- `studio.manifest.gen.ts` is code, not JSON, because overrides may be imported
  references. Serializable descriptors stay data-only; functions stay static imports.
- Dev CLI writes real files. Cloud `@kwiva/{neon,cloudflare}/build` injects the exact
  same sources through `Bun.build({ files })`. A parity test compares emitted text.
- Manifest schema version starts at `1` and is additive-only, like the model IR.
- Unknown model fields are ignored by older Studio builds; unknown manifest versions
  fail with an actionable error.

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

`StudioModelDescriptor` is derived from `ModelDefinition` and carries only:
`name`, `plural`, `label`, `group`, `icon`, `primaryKey`, `permission`,
`fields` (name, kind, label, nullable, enum values, description, hidden/visible,
read-only, cell kind, form kind), `relations`, `capabilities` (list/create/update/
delete/restore/forceDelete/export/search/audit), `softDelete`, `tenantField`, and
`defaultView`. It never carries a model instance, DB handle, or closure.

### 4.4 Config section

`src/config/studio.ts` is a plain `defineConfig` section, not a factory, matching
ADR-0013/ADR-0009.

```ts
import { defineConfig } from "@kwiva/core";

export default defineConfig({
  enabled: true,
  route: "/studio",
  guard: "studio.access", // ability checked with can(); deny by default

  branding: { title: "Acme Ops", logo: "/brand.svg" },
  theme: { default: "system", allowSwitch: true },

  models: {
    include: "*", // or ["post", "user"]
    exclude: [],
    groupBy: "permission", // permission | model | custom
    labels: { post: "Article" },
    icons: { post: "document" },
  },

  features: {
    dashboard: true,
    globalSearch: true,
    commandPalette: true,
    audit: true,
    users: "auto", // auto | enabled | disabled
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
    scope: "auto", // uses currentTenant() + ModelOptions.tenantField
    allowPlatformAdmin: true,
  },

  preferences: { store: "local" }, // local | server:<adapter>
  assets: { stylesheet: "/assets/studio.css" },
});
```

Validation lives in `@kwiva/studio/server` (`validateStudioConfig`) and is called by
the shared boot seam. `enabled: false` means no Studio pages, routes, assets, or client
chunk are emitted. Config values must never contain secrets.

### 4.5 App-facing factories

All factories use convention-based naming: the `const` name is the identity and
must end with the construct suffix. The first argument may be a model reference;
that is not a string name argument.

```tsx
// src/app/studio/screens/posts-studio-screen.tsx
import { defineStudioScreen } from "@kwiva/studio";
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

```tsx
// src/app/studio/actions/publish-posts-studio-action.ts
import { defineStudioAction } from "@kwiva/studio";

export const PublishPostsStudioAction = defineStudioAction({
  label: "Publish",
  ability: "posts.publish",
  scope: "row", // row | bulk | global
  confirm: { title: "Publish selected posts?" },
  run: async ({ client, selected, notify }) => {
    await Promise.all(selected.map((row) => client.posts.publish(row.id)));
    notify.success("Published");
  },
});
```

```tsx
// src/app/studio/widgets/failed-jobs-studio-widget.tsx
import { defineStudioWidget } from "@kwiva/studio";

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

### 4.6 Discovery and routing

- Add three opaque `UnitKind`s to `packages/core/src/app/discover.ts`:
  `studioScreens`, `studioActions`, `studioWidgets`. Default folders are the three
  above. Discovery stays flat like other non-page units.
- Add matching additive arrays and opaque interfaces to
  `packages/core/src/app/define-app.ts`. No `@kwiva/studio` import in core.
- `packages/testing/src/boot/boot-app-root.ts` does the real wiring:
  validates `config.studio`, builds `studioManifest` (explicit option wins over
  discovery), creates the Studio controller via `@kwiva/studio/server`, and adds
  generated additive pages to the page controller.
- CLI build/dev emits concrete additive pages through `definePage(path, ...)`, so
  route matching does not depend on a new splat feature:
  `/studio/{model}`, `/studio/{model}/new`, `/studio/{model}/:id`, and
  `/studio/{model}/:id/edit` are generated per included model.
- Ops pages are generated once from enabled features.
- The client entry loads the base bundle for public pages and a separate
  `entry.studio.tsx` for `/studio/**`. The asset manifest records both scripts and
  the Studio stylesheet.

### 4.7 Security model

1. **Shell guard:** every Studio page and API request calls `can(guard)` from
   `@kwiva/auth`; absent ability means deny. `requireAuth` runs first.
2. **Per-model abilities:** derived from `ModelOptions.permission` or the pluralized
   model name:
   `{segment}.view`, `.create`, `.update`, `.delete`, `.restore`, `.forceDelete`,
   `.export`, `.audit`, `.attach`, `.detach`.
3. **Action abilities:** `defineStudioAction.ability` is checked server-side. UI
   hiding is cosmetic only.
4. **Tenant scoping:** server injects `filter.<tenantField>=currentTenant()` for
   models with `tenantField`; client-supplied overrides for that field are ignored.
   Platform staff need `studio.tenant.bypass` and every bypass is audited.
5. **Policy scoping:** list/detail requests run policy checks before rendering.
   Row-level filtering is applied in the query where a policy exposes a query scope;
   otherwise V1 filters the returned page and reports `limited: true` in `meta`.
6. **Soft delete:** default lists exclude trashed rows. Trash view requires
   `.viewTrashed`; restore requires `.restore`; purge requires `.forceDelete`.
7. **Audit:** sensitive operations (create/update/delete/restore/purge/impersonate/
   tenant bypass/credential views) write an additive audit row. `hidden`,
   `guarded`, and configured `redact` fields are never stored in diffs.
8. **Impersonation:** opt-in, audited, short-lived, visibly bannered, and exits back
   to the original session. Never enabled by default in cloud.
9. **CSRF:** reuse existing session/cookie middleware; Studio adds no token in the
   bundle and no separate auth path.
10. **No raw data access:** Studio uses generated REST routes and typed client.
    Server-only ops use adapter interfaces, never ad-hoc SQL outside `@kwiva/data`.

### 4.8 Data flow

```text
ModelDefinition (frozen IR)
   → CLI codegen (dev) / provider build codegen (cloud)
   → studio.manifest.gen.ts + studio-pages.gen.ts
   → shared boot seam (@kwiva/testing/boot)
   → Studio controller + additive pages
   → typed REST routes + @kwiva/client hooks
   → ui-kit DataTable/Form/patterns
   → policy/tenant/audit middleware on every request
```

Studio is a **client** of the same REST surface as the app. S4 extends that REST
surface additively; it does not create a parallel Studio API for CRUD.

---

## 5. Maximal feature inventory

Every item below is in scope for at least one wave. Bracketed labels show the
target tier/wave.

### 5.1 Shell and navigation

- [ ] `/studio` dashboard shell with sidebar, topbar, breadcrumbs, user menu [V1/S2]
- [ ] Auto-generated nav tree from model groups/permissions [V1/S2]
- [ ] Custom nav group, icon, order, and label per screen [V1/S6]
- [ ] Branding: title, logo, favicon, accent token override [V1/S2]
- [ ] Theme: system/light/dark with token swap, no FOUC [V1/S2]
- [ ] Command palette (`⌘K`/`Ctrl+K`): models, ops screens, actions, recent items [V1.x/S5]
- [ ] Global search across search-enabled models via `@kwiva/search` [V1.x/S5]
- [ ] Responsive layout: drawer sidebar, stacked cards for narrow screens [V1/S8]
- [ ] Skip links, focus management, ARIA live regions, keyboard-only flows [V1/S8]
- [ ] i18n catalog with labels from model fields and Studio strings [V1.x/S8]
- [ ] Studio-only client chunk and stylesheet [V1/S2]

### 5.2 Generated CRUD

- [ ] List page for every included model [V1/S2]
- [ ] Detail page with field groups and relation previews [V1/S3]
- [ ] Create page with schema-derived form [V1/S2]
- [ ] Edit page with prefilled form [V1/S2]
- [ ] Delete with confirmation; soft delete where enabled [V1/S3]
- [ ] Typed columns for all 13 field kinds [V1/S3]
- [ ] Enum filters from `FieldDefinition.enumValues` [V1/S3]
- [ ] Relation filters and relation pickers [V1.x/S3]
- [ ] Full-text search where `ModelOptions.search` exists [V1/S3]
- [ ] Server-driven sort, page, perPage [V1/S2]
- [ ] Saved views and column chooser (local store first) [V1.x/S5]
- [ ] Row actions and bulk actions with policy gating [V1/S3]
- [ ] Inline edit for simple scalar fields [V1.x/S3]
- [ ] CSV/JSON export with caps and audit entry [V1.x/S4]
- [ ] Empty, loading, error, forbidden, and not-found states [V1/S2]
- [ ] Optimistic mutations with query invalidation [V1/S2]
- [ ] Prefetch first page on SSR [V1.x/S2]

### 5.3 Forms by field kind

- [ ] `id`/`uuid`: read-only generated value [V1/S3]
- [ ] `string`/`text`: input/textarea/markdown override [V1/S3]
- [ ] `integer`/`bigint`/`float`: numeric input with min/max when available [V1/S3]
- [ ] `boolean`: switch/checkbox [V1/S3]
- [ ] `date`/`time`/`dateTime`: native/Base UI pickers, timezone label [V1/S3]
- [ ] `enum`: select/radio from `enumValues` [V1/S3]
- [ ] `json`: validated code/JSON editor [V1.x/S3]
- [ ] Relation editors: `belongsTo`, `hasOne`, `hasMany`, `manyToMany`, `hasOneThrough`,
      `hasManyThrough`, `morphTo`, `morphMany`, `morphToMany` [V1.x/S3]
- [ ] File/image fields through `@kwiva/storage` and `useUpload` [V1.x/S5]
- [ ] Validation errors mapped through `useForm` `fields` shape [V1/S2]
- [ ] `fillable`/`guarded`/`hidden`/`visible` respected in form and serialization [V1/S3]

### 5.4 Soft delete, audit, tenancy

- [ ] Trash view with `withTrashed` and `onlyTrashed` [V1/S3]
- [ ] Restore and purge actions with abilities and confirmations [V1/S3]
- [ ] Additive `studio_audit_events` migration/model [V1/S3]
- [ ] Audit timeline on detail pages [V1/S3]
- [ ] Audit filters by actor, model, action, tenant, date [V1/S3]
- [ ] Redaction of sensitive fields and audit retention pruning [V1/S3]
- [ ] Tenant context badge and tenant switcher when adapter exists [V1.x/S5]
- [ ] Platform-admin tenant bypass with audit and explicit banner [V1.x/S5]

### 5.5 Dashboard and ops screens

- [ ] Dashboard with model counts and recent records [V1/S2]
- [ ] `defineStudioWidget` dashboard slots [V1/S6]
- [ ] Queue: pending, running, failed, DLQ, retry, prune, batch progress [V1/S5]
- [ ] Schedule: task list, next run, timezone, run-now, pause/resume [V1/S5]
- [ ] Users: list, search, create/update, ban/unban, role/ability view [V1.x/S5]
- [ ] Sessions: active sessions, force sign-out, device/IP metadata [V1.x/S5]
- [ ] Impersonation: start/stop, audited, gated, banner [V1.x/S5]
- [ ] Tenants: list, owner, plan, switch, scope status [V1.x/S5]
- [ ] Audit: global history and replayable filter links [V1/S5]
- [ ] Storage: disks, prefixes, browse/upload/download/delete, usage summary [V1.x/S5]
- [ ] Search: index status, query playground, reindex trigger [V1.x/S5]
- [ ] MCP: tool catalog, schemas, read-only state, safe invoke console [V1.x/S5]
- [ ] Settings: model-backed settings sections and env-overlay indicators [V1/S5]
- [ ] Events: recent domain/job events via ring buffer or adapter [V1.x/S5]
- [ ] Health/doctor: config, dialect, provider, migrations, manifest, routes, assets [V1/S5]
- [ ] Feature availability badges when an adapter is absent or non-durable [V1/S5]

### 5.6 Customization

- [ ] Partial field overrides: label, hidden, read-only, cell/form renderer, help text [V1/S6]
- [ ] Partial table overrides: columns, filters, search fields, default sort [V1/S6]
- [ ] Fully custom screen through `CrudPage` patterns [V1/S6]
- [ ] Custom row/bulk/global actions with abilities [V1/S6]
- [ ] Custom dashboard widgets [V1/S6]
- [ ] Custom navigation groups/icons/order [V1/S6]
- [ ] Override merge rules: generated base → app overrides → runtime feature flags [V1/S6]
- [ ] Deterministic conflict errors for duplicate model/screen/action identities [V1/S6]

### 5.7 Local/cloud parity

- [ ] Bun dev generates manifest/pages from disk and serves Studio chunk [V1/S2]
- [ ] Neon Functions build injects Studio manifest/assets via `Bun.build({ files })` [V1/S7]
- [ ] Cloudflare Workers build injects Studio manifest/assets via `Bun.build({ files })` [V1/S7]
- [ ] Asset URLs come from manifest, not disk paths [V1/S7]
- [ ] No `bun`/`bun:` specifier, runtime disk scan, or secret in Studio bundles [V1/S7]
- [ ] Non-durable job/search/storage adapters degrade with visible status [V1/S7]
- [ ] Parity test: dev-emitted manifest text equals injected cloud source [V1/S7]
- [ ] Cold-start budget check includes Studio pages and manifest size [V1/S7]

### 5.8 Later / opt-in

- [ ] Preact mode once the React-specific SSR/hydration seam has an adapter [Later/S8]
- [ ] Read-only raw SQL console behind `studio.sql.enabled`, audited [Later]
- [ ] Server-side saved views and per-user preferences [Later]
- [ ] External i18n catalog sync [Later]
- [ ] Advanced row-level policy query scoping for paginated totals [Later]
- [ ] Workflow/approval designer [Later]

---

## 6. Wave plan

Each wave ends with a green local gate and a small changeset. Commit after each
numbered task group; do not land a wave as one giant commit.

### S0 — Decisions and spikes

**Goal:** remove ambiguity before package creation.

1. Confirm package names, versions, and initial subpaths:
   - `@kwiva/ui-kit@0.0.1` (`.`, `/build`)
   - `@kwiva/studio@0.0.1` (`.`, `/manifest`, `/server`)
2. Confirm the exact Base UI React package name/version from the registry and pin it.
   Candidate: `@base-ui/react`; record the decision in the ADR rather than leaving it
   implicit.
3. Decide Tailwind integration for the Bun client build. Preferred: `@kwiva/ui-kit/build`
   compiles CSS to `src/.kwiva/dist/studio.css`, CLI/providers copy it into assets.
4. Resolve ADR numbering. Preferred: reserve ADR-0038+ for Studio/ui-kit because
   provider plans already reserve 0025–0037.
5. Confirm the guard contract: ability string first; custom gate support through an
   app-defined policy/gate and ability adapter.
6. Confirm provider order. Target both in the architecture; if scheduling forces a
   sequence, validate Neon first for long-running Functions, then Cloudflare.
7. Confirm Preact is Later, not V1.

**Files:** ADRs under `docs/framework/adr/`, this plan, package-map/feature-catalog
placement notes. **No runtime code.**

**Gate:** decisions recorded; no open question blocks S1.

---

### S1 — `@kwiva/ui-kit` foundation

**Goal:** a real component package with owned engines, no Studio dependency.

1. Scaffold `packages/ui-kit/`:
   - `package.json`, `tsconfig.json`, `README.md`
   - `src/index.ts`, `src/tokens/index.ts`, `src/primitives/index.ts`,
     `src/components/index.ts`, `src/patterns/index.ts`, `src/build/index.ts`
   - follow the folder-convention rule: every domain folder has `index.ts`.
2. Add design tokens:
   - CSS variables for color, radius, spacing, typography, shadow, z-index.
   - light/dark/system theme contract matching archived `--color-*`/`--radius-*` style.
   - token-only cross-package surface; no Tailwind class names leak to consumers.
3. Wrap Base UI primitives behind stable names:
   `Dialog`, `Popover`, `Select`, `Tabs`, `Toast`, `Tooltip`, `Menu`, `Checkbox`,
   `Switch`, `DatePicker`. Own focus/ARIA behavior in the wrapper, not in Studio.
4. Build components:
   - `DataTable` with generic typed columns, filters, sort, pagination, selection,
     row/bulk actions, empty/loading states, density, responsive card fallback.
   - `Form`, `Form.Text`, `Form.Select`, `Form.Date`, `Form.Boolean`, `Form.Json`,
     `Form.Relation`, field errors, submit state.
   - `Sidebar`, `Topbar`, `Breadcrumbs`, `CommandPalette`, `EmptyState`, `Avatar`,
     `Badge`, `ErrorState`, `ToastRegion`.
5. Build patterns:
   `CrudPage`, `SettingsPage`, `DashboardGrid`, `ShellLayout`.
6. Add `ui-kit/build` CSS compiler and asset descriptor.
7. Update `test/functionality/engine-imports.test.ts`:
   - Base UI package and `tailwindcss` owned only by `packages/ui-kit`.
   - add `packages/ui-kit` to `react`/`react-dom` owners.
8. Update `docs/framework/06-package-map.md` and `07-feature-catalog.md`; add changeset.

**Tests:** token contract, primitives wrapper behavior, DataTable sorting/selection/
pagination with fake data, Form error mapping, CSS build output snapshot, a11y
keyboard tests for dialog/menu/select.

**DoD:** `bun test packages/ui-kit`, `bun run typecheck`, functionality suite green;
no barrel removals; all new files under 400 lines and functions under 80 lines.

**Commit points:** scaffold+tokens; primitives; components; patterns+build; gates/docs.

---

### S2 — Studio skeleton and one-model CRUD

**Goal:** local Studio boots, renders a dashboard and full CRUD for one model.

1. Scaffold `packages/studio/`:
   - `src/index.ts`, `src/manifest/index.ts`, `src/server/index.ts`
   - domain folders with `index.ts`: `screen/`, `action/`, `widget/`, `shell/`,
     `crud/`, `config/`, `manifest/`, `server/`.
2. Add `@kwiva/studio/manifest` types and deterministic builders:
   `deriveModelDescriptor`, `mergeManifest`, `validateManifest`, descriptor sort.
3. Add config validation in `src/config/studio-config.ts`.
4. Extend core discovery additively:
   - `packages/core/src/app/discover.ts`: add three `UnitKind`s and folders.
   - `packages/core/src/app/define-app.ts`: add opaque interfaces/arrays.
   - no new imports in core.
5. Add factories:
   - `defineStudioScreen`, `defineStudioAction`, `defineStudioWidget` with suffix
     validation and frozen return values.
6. Add `packages/cli/src/codegen/studio-manifest.ts` and `studio-pages.ts`:
   - derive descriptors from discovered models;
   - merge app overrides;
   - emit deterministic modules and additive `definePage` descriptors;
   - emit `entry.studio.tsx` and asset manifest entries.
7. Add generated modules to `buildClientBundle` and dev server asset serving.
8. Extend `packages/testing/src/boot/boot-app-root.ts`:
   - add `studioManifest` option;
   - validate config;
   - mount studio controller and additive pages when enabled;
   - keep `enabled: false` a true no-op.
9. Add `createStudioController` in `@kwiva/studio/server` with shell guard and
   health route.
10. Implement `StudioShell`, `CrudPage`, list/create/edit for one fixture model using
    `useList`, `useResource`, `useForm`, `useMutation`, and ui-kit patterns.
11. Update `docs/framework/project-structure.md` with the three Studio folders and
    generated artifacts; add changesets for core, cli, testing, studio.

**Tests:** factory suffix/identity, config validation, manifest derivation from one
model, generated page paths, boot with/without Studio, shell guard, one-model E2E
(create/list/edit/delete), client chunk isolation.

**DoD:** `kwiva dev` on a fixture app serves `/studio` and CRUD for one model;
`bun run ci` green.

**Commit points:** manifest types; core seams; factories; codegen; boot wiring; UI shell/CRUD.

---

### S3 — Full CRUD, policies, tenancy, soft delete, audit

**Goal:** all generated model screens obey the archived guarantees.

1. Map every `FieldKind` to a cell and form renderer; fail closed with a visible
   unsupported-field state rather than crashing.
2. Implement relation panels and relation form controls from `RelationDefinition`;
   start with `belongsTo`/`hasMany`/`manyToMany`, then through/morph variants behind
   adapter checks.
3. Add enum filters, search, sort, pagination, and default views to `DataTable`.
4. Add row/bulk/global action registry with server-side ability enforcement.
5. Add tenant filter injection from `currentTenant()` and `tenantField`; ignore
   client-supplied tenant overrides.
6. Add trash view, restore, and purge using the existing `beforeRestore`/
   `beforeForceDelete` hook vocabulary and `ModelOptions.softDelete`.
7. Add additive audit table/model and migration:
   `packages/studio/src/server/audit/`, `src/.kwiva` codegen template, CLI
   `kwiva studio:install` or generator-assisted migration.
8. Add audit sink to create/update/delete/restore/purge/sensitive ops; redact fields.
9. Add audit timeline to detail pages and standalone audit screen.
10. Add policy-binding tests for every ability in section 4.7.

**Tests:** field-kind matrix, relation matrix, tenant leak attempts, soft-delete
lifecycle, audit redaction, bulk action denial, policy deny-by-default, generated
migration idempotence.

**DoD:** no CRUD action can bypass a policy or tenant scope; audit rows exist for
sensitive operations; all matrix tests green.

**Commit points:** renderers; relations; policy/tenant; trash; audit.

---

### S4 — Additive REST query contract

**Goal:** let the Studio DataTable use server-driven filtering without a parallel API.

Extend `packages/data/src/rest/` additively; keep the default list response an array
so existing clients do not break.

1. Add `parseRestQuery` around `parsePagination`:
   - `filter.<field>=value` with repeated values as OR, different fields as AND;
   - `sort=-field` / `sort=field`;
   - `q=` for models with `ModelOptions.search`;
   - `withTrashed=1`, `onlyTrashed=1`;
   - `meta=1` returns an envelope only when explicitly requested.
2. Add scope hooks to `restRoutes` so the server can inject tenant/policy constraints
   before pagination. Client-supplied tenant fields are replaced, not merged.
3. Preserve clamps: page ≥ 1, size 1..100, sort allowlist from IR fields.
4. Add CSV/JSON export endpoint or server handler with caps and audit.
5. Update the typed client/route-tree codegen so Studio gets typed query args.
6. Document the query contract in the data and REST docs.

**Tests:** pagination unchanged, filter combinations, invalid sort rejection, search
integration, trashed modes, `meta=1` shape, scope injection, export caps.

**DoD:** existing REST tests unchanged; new additive tests green; Studio list uses
the REST query contract.

**Commit points:** parser; scope hooks; meta/export; docs/types.

---

### S5 — Ops screens and adapters

**Goal:** ship the full operations surface defined in 5.5.

1. Define adapter interfaces in `@kwiva/studio/server`:
   `StudioUsersAdapter`, `StudioSessionsAdapter`, `StudioTenantsAdapter`,
   `StudioQueueAdapter`, `StudioScheduleAdapter`, `StudioStorageAdapter`,
   `StudioSearchAdapter`, `StudioMcpAdapter`, `StudioSettingsAdapter`,
   `StudioEventsAdapter`, `StudioHealthAdapter`, `StudioPreferenceStore`.
2. Provide default adapters from existing packages where possible:
   - queue/schedule → `@kwiva/jobs` (`failedJobs`, `retryFailed`, `batchProgress`,
     schedules);
   - search → `@kwiva/search` (`searchAcross`);
   - storage → `@kwiva/storage` disks/assets;
   - MCP → `@kwiva/mcp` generation/tool catalog;
   - users/sessions → auth stores when available.
3. Mark absent/non-durable adapters with visible capability badges; never show a
   control that cannot work.
4. Build dashboard and widgets; wire command palette and global search.
5. Build queue/schedule screens with retry, prune, run-now, pause/resume.
6. Build users/sessions/impersonation/tenants screens behind abilities and config.
7. Build audit, settings, storage, search, MCP, events, and health screens.
8. Add `kwiva studio:doctor` CLI command that wraps the health adapter checks.

**Tests:** adapter contract tests, capability badge rendering, queue retry, schedule
run-now (fake queue), storage upload/download with fake disk, search playground with
fake index, MCP catalog read-only, impersonation audit, tenant bypass audit.

**DoD:** every enabled feature either works through an adapter or is visibly
unavailable; no adapter imports a sealed engine outside its owner package.

**Commit points:** adapters; dashboard/search; jobs screens; identity/tenancy screens;
resource screens; doctor.

---

### S6 — Customization, generators, and examples

**Goal:** the archived override story works exactly as promised.

1. Finalize override merge order and conflict errors.
2. Implement partial screen overrides and fully custom `CrudPage` usage.
3. Add action/widget registration and nav overrides.
4. Add three `make:` kinds:
   - `packages/cli/src/make/registry.ts`
   - `packages/cli/src/make/templates.ts`
   - generated paths and suffixes from section 4.5.
5. Add example app config and Studio overrides under `examples/`.
6. Document customization in `docs/framework/` and the generated example README.

**Tests:** generator output snapshots, const-name suffix validation, override merge
unit tests, example app boots with overrides, custom action appears only with ability.

**DoD:** every app-facing Studio construct has a factory and a `make:` generator
(ADR-0009 definition of done).

**Commit points:** override engine; generators; example; docs.

---

### S7 — Local/cloud parity

**Goal:** the same Studio works on Bun, Neon Functions, and Cloudflare Workers.

1. Add `buildStudioManifest()` and `buildStudioAssets()` helpers consumed by:
   - `packages/cli/src/server/build.ts`;
   - `packages/neon/src/build/*` from `docs/integrations/neon.md`;
   - `packages/cloudflare/src/build/*` from `docs/integrations/cloudflare.md`.
2. Inject all generated Studio modules through `Bun.build({ files })`.
3. Extend the shared boot seam with an explicit generated manifest option; dev and
   cloud both pass it, so neither path re-scans disk at runtime.
4. Add asset manifest entries for `studio.js` and `studio.css` in local, Functions,
   and Workers builds.
5. Add bundle gates: no `bun` specifier, no `node:fs` in browser chunk, no source-tree
   paths, no connection string or secret literal.
6. Add startup/size checks: manifest size, Studio chunk size, Workers 64 MiB limit,
   Workers 1-second startup budget, Functions cold-start budget.
7. Add provider parity fixtures and a text-equality test for injected modules.
8. Document provider-specific limitations (memory queue, local disk, previews).

**Tests:** local build smoke, Neon Functions artifact smoke, Cloudflare Worker smoke,
asset serving, parity diff, bundle forbidden-pattern scan, cold-start measurement.

**DoD:** `/studio` and one CRUD round-trip pass in local, Neon, and Cloudflare test
deployments; no cloud artifact violates the provider gates.

**Commit points:** build helpers; boot manifest option; provider integration; gates/docs.

---

### S8 — Polish, accessibility, performance, release

**Goal:** production-quality final pass.

1. WCAG 2.2 AA audit: focus order, contrast, labels, errors, tables, dialogs, toasts.
2. Keyboard-only E2E: command palette, list selection, forms, dialogs, trash flows.
3. Responsive E2E at mobile/tablet/desktop widths.
4. i18n catalog extraction and missing-key check.
5. Performance: route chunk budgets, SSR prefetch, query dedupe, virtualization policy
   for very large lists, CSS size budget.
6. Optional Preact spike recorded as Later; do not change React SSR in this wave.
7. Update all docs: package map, feature catalog, project structure, Studio guide,
   UI-kit guide, provider docs, ADR index.
8. Final changesets with semver notes and upgrade guides.

**Tests:** axe/Playwright accessibility, visual regression for shell/table/form,
performance budgets, docs link check.

**DoD:** `bun run ci` and
`bun test test/functionality/ --path-ignore-patterns="archive"` both green; release
changesets reviewed.

---

## 7. Verification matrix

Run these after every wave and before any merge.

| Level         | Command / check                                                 | What it proves                                                 |
| ------------- | --------------------------------------------------------------- | -------------------------------------------------------------- |
| Typecheck     | `bun run typecheck`                                             | Strict TS, `noUncheckedIndexedAccess`, `verbatimModuleSyntax`. |
| Unit          | `bun test packages/ui-kit packages/studio packages/data`        | Pure contracts, factories, parsers, adapters.                  |
| App tests     | `bun run test`                                                  | Workspace package tests.                                       |
| Functionality | `bun test test/functionality/ --path-ignore-patterns="archive"` | Engine seals, graph, barrel surface, size budgets, folders.    |
| Full CI       | `bun run ci`                                                    | Typecheck + tests + CI validation.                             |
| E2E local     | Playwright against `kwiva dev` fixture                          | Real CRUD and shell flows.                                     |
| E2E cloud     | Functions/Worker smoke fixtures                                 | Local/cloud parity and forbidden-pattern gates.                |

Gate updates expected in S1–S7:

| Gate                        | Required change                                                                                                                    |
| --------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| `engine-imports.test.ts`    | Add Base UI and Tailwind owners (`packages/ui-kit`); add ui-kit/studio to React owners; never add engine imports to Studio itself. |
| `graph.test.ts`             | No new cycles; core stays zero-`@kwiva/*`; no unused runtime deps; `KNOWN_UNUSED` may only shrink.                                 |
| `barrel-surface.test.ts`    | New subpaths add symbols; existing symbols are never removed or renamed in additive work.                                          |
| `size-budget.test.ts`       | New files ≤400 lines, non-test functions ≤80 lines; baseline may only shrink.                                                      |
| `folder-convention.test.ts` | Every new `packages/{ui-kit,studio}/src/**` domain folder has `index.ts`; no new baseline entries.                                 |

---

## 8. Documentation and release updates

Required doc edits across the waves:

- `docs/framework/06-package-map.md`: add `@kwiva/ui-kit` and `@kwiva/studio`, their
  public surfaces, subpaths, and dependency edges.
- `docs/framework/07-feature-catalog.md`: add `defineStudioScreen`,
  `defineStudioAction`, `defineStudioWidget`, generators, folders, suffixes.
- `docs/framework/project-structure.md`: add Studio folders and generated artifacts.
- New `docs/framework/studio.md`: usage guide (enable, config, CRUD, overrides, ops,
  security, local/cloud).
- New `docs/framework/ui-kit.md`: tokens, components, patterns, theming, a11y/i18n.
- `docs/integrations/neon.md` and `cloudflare.md`: add Studio manifest/asset notes to
  their build pipelines and wave checklists.
- `docs/phases/00-master-plan.md`: mark M12 active/complete as waves land.
- `docs/r1-r2-r3.md`: add Studio entries to the applicable release checklist without
  rewriting historical R0–R3 status.
- Changesets: new packages at `0.0.1`; additive minors for any existing package whose
  surface or boot seam changes; no breaking changes.

---

## 9. ADRs to add

Start numbering at **ADR-0038** unless S0 resolves the provider reservation conflict.

| ADR              | Decision                                                                                                                  |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------- |
| ADR-0038         | `@kwiva/ui-kit` owns Base UI + Tailwind; token-only cross-package contract.                                               |
| ADR-0039         | `@kwiva/studio` package with `.`, `/manifest`, `/server`; generated UI, no visual builder.                                |
| ADR-0040         | Generated Studio manifest/pages/assets; dev writes files, cloud injects via `Bun.build({ files })`.                       |
| ADR-0041         | Studio security: ability guard, per-model abilities, tenant injection, soft delete, additive audit, opt-in impersonation. |
| ADR-0042         | Additive REST query contract: `filter.*`, `sort`, `q`, trash params, optional `meta=1`; array response stays default.     |
| ADR-0043         | Studio local/cloud asset and adapter parity for Neon Functions and Cloudflare Workers.                                    |
| ADR-0044 (Later) | Preact mode and the SSR/hydration adapter seam.                                                                           |

---

## 10. Risks and mitigations

| Risk                                                             | Mitigation                                                                                                  |
| ---------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| Package cycle (`studio → testing → studio` or `ui-kit → studio`) | Keep ui-kit Studio-agnostic; studio never depends on cli/testing/providers; graph gate every wave.          |
| Engine seal broken by Base UI/Tailwind                           | Single owner `packages/ui-kit`; CLI/providers call `@kwiva/ui-kit/build`; engine-import gate updated in S1. |
| Manifest drift between dev and cloud                             | One builder, deterministic output, parity text-equality test, cloud builds inject same generated source.    |
| Cloud cold start or Worker size exceeded                         | Studio chunk separate, manifest data-only, no runtime discovery, size/startup gates in S7.                  |
| Policy bypass through Studio                                     | Server-side `authorize`/`can` on every route; UI hiding is cosmetic; deny-by-default tests.                 |
| Tenant data leak                                                 | Server-injected tenant filter, client override ignored, bypass ability + audit + banner.                    |
| Audit stores secrets                                             | Redact `hidden`/`guarded`/configured fields; audit sink tests; retention pruning.                           |
| File/function budget violations                                  | Split codegen renderers, adapters, and components by domain; baselines may only shrink.                     |
| Barrel snapshot churn                                            | Add exports only; introduce subpaths deliberately; review snapshot diffs.                                   |
| Impersonation abuse                                              | Off by default, short-lived, audited, visible banner, explicit exit path.                                   |
| Non-durable adapters in cloud                                    | Capability badges and provider docs; never present memory queue as durable.                                 |
| Override conflicts                                               | Deterministic merge order and duplicate-identity errors in S6.                                              |
| Preact pressure                                                  | Record as Later; keep components free of avoidable React-only APIs but do not block V1.                     |

---

## 11. Open decisions

Recommended defaults are already reflected in this plan; confirm in S0.

1. **Cloud priority** — target both providers in architecture; if sequencing is needed,
   validate Neon Functions first, then Cloudflare Workers.
2. **UI kit scope** — full Base UI + Tailwind v4 kit (recommended) versus a lean
   React/CSS-only set. The archive and this plan assume the full kit.
3. **Audit and impersonation** — include additive audit in V1; impersonation in V1.x
   and disabled by default (recommended). Deferring audit entirely would weaken the
   guarantee.
4. **Shell shape** — single `/studio` shell with generated concrete pages (recommended)
   versus a separate admin app. This plan rejects the separate app.
5. **ADR numbering** — use 0038+ because provider plans reserve 0025–0037
   (recommended).
6. **Base UI package/version** — confirm exact registry name and pin in S0.
7. **Preference persistence** — local storage for V1; server adapter later.
8. **Raw SQL console / Preact** — Later, opt-in, not V1.

These are decisions, not blockers for writing this plan. They block S1 implementation
until recorded in ADRs.

---

## 12. Final definition of done

Studio is complete when:

1. A fresh app with `studio.enabled: true` boots under `kwiva dev` and serves all
   generated CRUD and enabled ops screens.
2. The same app builds and serves `/studio` on Neon Functions and Cloudflare Workers
   from injected generated manifests, with no runtime disk discovery.
3. Every model screen derives from the frozen IR; overrides are code-level and
   generated artifacts are deterministic.
4. Every action is policy/tenant/soft-delete aware server-side; sensitive actions are
   audited; secrets never enter bundles or audit diffs.
5. `@kwiva/ui-kit` owns Base UI/Tailwind and exposes tokens, primitives, components,
   patterns, a11y/i18n, and a build seam.
6. All three Studio factories have matching `make:` generators and documented folders.
7. Package map, feature catalog, project structure, ADRs, provider docs, examples, and
   changesets are updated.
8. `bun run ci` and
   `bun test test/functionality/ --path-ignore-patterns="archive"` pass, and local
   plus cloud smoke E2E flows pass.
