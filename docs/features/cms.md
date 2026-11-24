# Kwiva CMS Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build Kwiva CMS as a separately installed, EmDash-like content platform for Kwiva apps. It combines structured content, visual authoring, drafts, revisions, scheduling, signing and preview, media, taxonomies, menus, search, SEO, feeds, themes, importers, and a safe extension model while staying inside Kwiva’s `defineX`, frozen model IR, engine-seal, generated-manifest, and deployment-parity guarantees.

**Architecture:** Add `@kwiva/cms` as a separate package with root, `/content`, `/editor`, `/server`, `/render`, and `/build` subpaths. CMS collections are declared with `defineX` factories and compiled by the CLI into a deterministic `CmsManifest`, Admin panel descriptors, structured editor schemas, public route descriptors, and asset manifests. CMS uses `@kwiva/admin` for authoring UI, `@kwiva/studio` for generated screen primitives, `@kwiva/data` for persistence and Postgres FTS, `@kwiva/storage` for media, and `@kwiva/jobs` for scheduling and import work. It never owns SQL, file bytes, provider SDKs, or a hosted control plane.

**Tech Stack:** Bun 1.4.0, strict TypeScript, `@kwiva/admin` as the separately installed panel builder, `@kwiva/studio` as the in-built opt-in generated-screen engine, `@kwiva/core` model IR, `@kwiva/data` JSON persistence and Postgres FTS, `@kwiva/storage` signed media URLs, `@kwiva/jobs` scheduling and importers, `@kwiva/events` lifecycle hooks, `@kwiva/ui-kit` visual components, and functionality gates under `test/functionality/`.

**Spec:**

- `docs/features/studio.md`
- `docs/features/admin.md`
- `docs/framework/07-feature-catalog.md`
- `docs/framework/06-package-map.md`
- `docs/framework/project-structure.md`
- `docs/framework/adr/ADR-0009-definex-surface-covenant.md`
- `docs/framework/adr/ADR-0013-convention-based-assembly.md`
- `docs/framework/adr/ADR-0020-search-postgres-fts.md`
- `docs/framework/adr/ADR-0022-model-ir-search.md`
- `docs/integrations/neon.md`
- `docs/integrations/cloudflare.md`
- `docs/features/cloud.md`
- `docs/features/ai-builder.md`

**Document map:** This file covers the separately installed CMS package. See `docs/features/studio.md` for the in-built, opt-in embedded UI engine, `docs/features/admin.md` for the separately installed panel builder that hosts CMS authoring, `docs/features/cloud.md` for the hosted control plane, and `docs/features/ai-builder.md` for the Lovable-like app builder.

**Audience and outcome:** This plan is for framework and package maintainers. After implementation, an app installs `@kwiva/cms`, enables `src/config/cms.ts`, declares collections, blocks, taxonomies, menus, and themes with `defineX` factories, and gets a content authoring panel at `/admin/cms` plus generated public routes. Editors can draft, preview, schedule, publish, and revise structured content without HTML storage, and developers get deterministic artifacts that work in Bun, Neon Functions, and Cloudflare Workers.

## Global Constraints

- Runtime and package manager are Bun 1.4.0. Use `bun install`, `bun test`, and `bun x`.
- Studio is in-built and opt-in. CMS consumes its generated-screen primitives through `@kwiva/admin`. CMS is a separate installed package and is never merged into framework core.
- Panel builder is a separate package. `@kwiva/cms` depends on `@kwiva/admin` for authoring panels and does not reimplement panel, table, or form infrastructure.
- App code imports only `@kwiva/*`. Base UI, Tailwind, React, Elysia, Eden, TanStack Query, Kysely, PGLite, Bun.SQL, evlog, Keyv, files-sdk, rich-text editor, sanitizer, XML/ZIP parser, and MCP SDK imports stay in their owning packages.
- Every public app-facing construct ships as a `defineX` factory plus a `kwiva make:<construct>` generator. The const name is the identity and uses the required suffix.
- The `@kwiva/*` package dependency graph is strictly acyclic. `@kwiva/core` has zero `@kwiva/*` dependencies. No package depends on `@kwiva/cli`.
- The model IR is frozen and additive-only. `MODEL_IR_VERSION` remains `1`. CMS consumes model references and additive search configuration; it does not change the core IR shape in V1.
- Configuration uses one `defineConfig` file per section under `src/config/`, with file name equal to the section key.
- Public barrel exports are additive-only. Existing symbols are never removed or renamed in additive work.
- New source files are at most 400 lines. New non-test functions are at most 80 lines. Baselines may only shrink.
- Every domain folder under `packages/*/src/` has an `index.ts`.
- Logging in framework runtime code goes through `@kwiva/core`’s logger. Do not add ad-hoc `console.log`.
- Generated source contains no timestamps, absolute local paths, credentials, connection strings, provider tokens, private keys, raw production rows, or provider management calls.
- CMS does not own SQL. Transactional content and revision rows live through `@kwiva/data` models.
- CMS does not own file bytes. Media lives through `@kwiva/storage` disks.
- CMS does not own deployment. Kwiva Cloud deploys apps that contain CMS.
- CMS does not add an LLM or sampling call to framework runtime code. AI Builder may generate CMS source patches through the Cloud-side builder service.
- V1 stores structured content as versioned JSON, never serialized HTML.
- V1 schemas are code-first. Runtime schema mutation is out of scope and requires an ADR amendment.
- Every draft, preview, publish, media, taxonomy, menu, extension, and import operation is authorized on the server. UI hiding is cosmetic only.
- Public rendering escapes all untrusted values, validates block structures, and allowlists URL protocols.

---

## 0. Product boundary

Kwiva CMS is an optional content layer inside a Kwiva app. Its authoring UI is an Admin panel mounted at `/admin/cms` by default, with `/cms` generated as a redirect alias. Its public output is rendered by generated routes from the same app.

CMS is not any of the following:

- A separately deployed CMS service.
- A hosted control plane. That is Kwiva Cloud.
- The in-built Studio surface. Studio remains the opt-in generated UI engine for models and ops screens.
- The generic panel builder. That is `@kwiva/admin`.
- A runtime page builder that stores arbitrary component trees from the database.
- A raw HTML page builder.
- A provider database console. Database Studio belongs to Kwiva Cloud.
- An AI builder. AI Builder may produce reviewed CMS source patches but CMS does not host prompt-to-app generation.
- A new search engine. Search stays in `@kwiva/data` Postgres FTS unless a future ADR approves another engine.
- A new storage engine. Media uses `@kwiva/storage`.

| Concern                                                    | Owner                           | Packaging            | Document                      |
| ---------------------------------------------------------- | ------------------------------- | -------------------- | ----------------------------- |
| Embedded generated CRUD and ops UI                         | `@kwiva/studio`                 | In-built, opt-in     | `docs/features/studio.md`     |
| Curated back-office panels and resources                   | `@kwiva/admin`                  | Separate package     | `docs/features/admin.md`      |
| Content authoring and delivery                             | `@kwiva/cms`                    | Separate package     | This plan                     |
| Hosted projects, deployments, databases, domains, security | `@kwiva/cloud`, `@kwiva/deploy` | Hosted product       | `docs/features/cloud.md`      |
| Prompt-to-app generation                                   | `@kwiva/ai`                     | Cloud-hosted builder | `docs/features/ai-builder.md` |

### 0.1 Reference feature mapping

| EmDash strength                                        | Kwiva CMS response                                                          |
| ------------------------------------------------------ | --------------------------------------------------------------------------- |
| Structured Portable Text instead of serialized HTML    | Additive `CmsPortableDocument` IR stored as JSON through `@kwiva/data`      |
| Admin panel, media library, menus, taxonomies, widgets | CMS panel built on `@kwiva/admin` primitives                                |
| Visual schema builder                                  | V1 schema is code-first; later schema drafts become reviewed source patches |
| Blog, marketing, and portfolio templates               | Starter collections and theme templates                                     |
| Revisions, drafts, scheduled publishing, FTS, RSS      | V1 or V1.x CMS capabilities                                                 |
| Passkey-first auth and RBAC                            | Reuse Kwiva auth; map CMS roles to abilities                                |
| Sandboxed plugins with capability manifests            | App-local extensions first; sandboxed runner only after ADR                 |
| Agent skills, CLI, MCP context                         | `kwiva cms:*` commands and deterministic manifest context for AI Builder    |
| WordPress migration                                    | Dry-run importer with media queue, mapping, and rollback                    |
| Portable storage and database layers                   | Reuse `@kwiva/data`, `@kwiva/storage`, and `@kwiva/search` seams            |

### 0.2 Deliberate divergence from EmDash

EmDash creates content types in the database through a visual schema builder. Kwiva CMS V1 does not.

Reason: Kwiva’s frozen model IR, REST derivation, CLI generators, generated manifests, and deployment parity all assume schema is source-defined. Runtime schema mutation would create a second source of truth and would make Neon and Cloudflare builds differ from dev.

Therefore:

- V1: `defineCmsCollection` compiles to model references, Admin resources, editor schemas, validation schemas, and render descriptors.
- V1.x: a “schema builder” produces a reviewable source patch using the same artifact discipline as AI Builder.
- Later: direct runtime schema mutation only after an ADR amendment and a versioned content-schema registry exists.

## 1. Reading order

Read these documents in order before implementing a wave:

1. `docs/features/studio.md` for in-built generated-screen guarantees and generated artifact names.
2. `docs/features/admin.md` for panel, resource, field, action, and widget primitives.
3. `docs/framework/07-feature-catalog.md` for `defineX` and `make:` rules.
4. `docs/framework/06-package-map.md` for the current package graph.
5. `docs/framework/adr/ADR-0009-definex-surface-covenant.md` for factory and engine-seal rules.
6. `docs/framework/adr/ADR-0013-convention-based-assembly.md` for config and default-folder conventions.
7. `docs/framework/adr/ADR-0020-search-postgres-fts.md` and `ADR-0022-model-ir-search.md` for search constraints.
8. `docs/features/cloud.md` for protected preview deployment integration.
9. `docs/features/ai-builder.md` before CM7 if generated patch integration is in scope.
10. The wave in section 7 that is being implemented.

## 2. Objective

Build a content platform that satisfies nine promises:

1. **Structured content:** rich text is a versioned document IR, not stored HTML.
2. **Fast authoring:** editors get a polished panel with drafts, revisions, preview, scheduling, and publishing.
3. **No schema drift:** collections are code-first and compile through the same generated artifacts as the rest of the app.
4. **No duplicate infrastructure:** CMS uses Admin, Studio, Data, Storage, Search, Jobs, Events, and Mail instead of forking them.
5. **Safe public rendering:** block renderers, URL allowlists, escaping, metadata validation, and strict unknown-block handling.
6. **Safe preview:** short-lived, hashed, revision-scoped tokens layered under Kwiva abilities and optional Cloudflare Access.
7. **Portable delivery:** generated public routes work in local Bun, Neon Functions, and Cloudflare Workers.
8. **Extensible without unsafe plugins:** app-local extensions declare capabilities; sandboxed execution waits for an ADR.
9. **Migration-ready:** WordPress import is dry-run first, idempotent, and rollbackable.

Include as much as possible by designing the full inventory now, tagging every item with a tier and wave, and shipping V1 and V1.x in contiguous waves. Later features stay behind explicit adapters so they do not distort V1.

## 3. Current-state findings

### 3.1 Packages

The active repo has 14 packages:

```text
@kwiva/core, @kwiva/data, @kwiva/http, @kwiva/auth, @kwiva/client,
@kwiva/ui, @kwiva/jobs, @kwiva/events, @kwiva/mail, @kwiva/cli,
@kwiva/testing, @kwiva/storage, @kwiva/search, @kwiva/mcp
```

The following packages are proposed or planned and do not exist yet:

```text
@kwiva/ui-kit
@kwiva/studio
@kwiva/admin
@kwiva/cms
@kwiva/deploy
@kwiva/cloud
@kwiva/ai
@kwiva/neon
@kwiva/cloudflare
```

Studio is in-built and opt-in in product terms. Admin and CMS are separately installed packages. `@kwiva/cms` must not be added as a dependency of core, Studio, Cloud, or any provider package.

### 3.2 IR and persistence seams

`packages/core/src/model/` exports the frozen IR with:

- `MODEL_IR_VERSION = 1`.
- Current field kinds including `json`.
- Relation kinds in `packages/core/src/model/fields.ts`.
- `ModelOptions.softDelete` and `ModelOptions.audit`.
- Additive search configuration from ADR-0022.

CMS stores document data in additive app models using existing `json` fields. CMS does not mutate the IR core shape in V1.

```ts
const CmsDocument = defineModel((f) => ({
  collection: f.string(),
  locale: f.string(),
  status: f.string(),
  revision: f.integer(),
  slug: f.string(),
  path: f.string().optional(),
  data: f.json(),
  body: f.json().optional(),
  publishedAt: f.dateTime().optional(),
}));
```

The actual model names and migration templates are generated from CMS manifest descriptors. Apps can override storage mappings, but they cannot bypass policy, tenant, or audit checks.

### 3.3 Storage and search seams

`@kwiva/storage` already provides:

- Disk registry.
- `put`, `get`, `head`, `exists`, `delete`, `list`, `url`, `signedUrl`, and `signedUploadUrl`.
- Tenant key prefixing.
- `StorageError`.

CMS media must use these APIs. No direct S3, R2, filesystem, or provider SDK call.

`@kwiva/data` owns Postgres FTS through:

- Additive model `search` block.
- `.search(term, options)`.
- `db.searchable(table, fields, { language? })`.
- `reindexSearch`.

CMS search must generate additive search configuration and call the data-layer search API. No new search engine in V1.

### 3.4 Admin seams to consume

`docs/features/admin.md` defines:

- `defineAdminPanel`, `defineAdminResource`, `defineAdminField`, `defineAdminAction`, `defineAdminWidget`, `defineAdminPage`.
- Admin manifest schema version 1.
- Panel base paths and abilities.
- Resource lowering into Studio screen descriptors.
- Field, table, relation, action, lens, metric, widget, tool, and notification primitives.
- Generated artifacts under `src/.kwiva/`.

CMS registers its authoring UI as an Admin panel. CMS-specific screens use Admin page and widget factories where possible; CMS owns only content-specific editors and services.

### 3.5 Generator conventions

`packages/cli/src/make/registry.ts` defines `MakeKind`, `MakeTarget`, and `MAKE_TARGETS`. `packages/cli/src/make/generator.ts` provides:

- `planConstruct(kind, rawName, now)`.
- `writeConstruct(root, kind, rawName, now)`.

All CMS generators use these helpers or an approved reviewed facade. Current rules: kebab-case file names, PascalCase const names, catalog suffix on the const, deterministic templates, and UTC-orderable timestamps only for migrations.

### 3.6 Existing gates

Current exact gate commands:

```bash
bun run typecheck
bun run test
bun run build
bun test test/functionality/ --path-ignore-patterns="archive"
bun run ci
```

Important gate facts:

- `engine-imports.test.ts` has no CMS editor, sanitizer, or importer owner yet.
- `graph.test.ts` has `KNOWN_UNUSED` with exactly four entries and that list may only shrink.
- `barrel-surface.test.ts` snapshots exports per entry point and is additive-only.
- `size-budget.test.ts` uses 400 lines per file and 80 lines per function; the file baseline has zero exceptions.
- `folder-convention.test.ts` has an empty `missingIndex` baseline.

### 3.7 ADR numbering conflict

Cloudflare reserves ADR-0025 through ADR-0037. Studio, Admin, Cloud, AI Builder, and modules propose later numbers. Resolve numbering in CM0 by allocating the next free contiguous block. Do not hard-code ADR numbers in source code.

## 4. Target product

### 4.1 Product shape

Authoring routes:

```text
/admin/cms
/admin/cms/collections/:collection
/admin/cms/collections/:collection/new
/admin/cms/collections/:collection/:id
/admin/cms/collections/:collection/:id/revisions
/admin/cms/collections/:collection/:id/preview
/admin/cms/media
/admin/cms/taxonomies/:taxonomy
/admin/cms/menus/:menu
/admin/cms/imports
/cms → redirect to /admin/cms
```

Public routes generated from collection routing:

```text
/posts
/posts/:slug
/pages/:path
/categories/:slug
/tags/:slug
/search
/rss.xml
/sitemap.xml
/cms/preview/:token
```

CMS ships a separate editor chunk. Public routes do not load the editor engine unless the page explicitly embeds visual editing, which is V1.x.

### 4.2 Feature tiers

| Tier  | Meaning                              | Examples                                                                                                                                                                                                                                           |
| ----- | ------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| V1    | Required for first release           | Code-first collections, structured document IR, authoring panel, drafts, revisions, preview, scheduling, publish, media, taxonomies, menus, FTS, SEO, feeds, sitemap, themes, app-local extensions, WordPress importer, generated artifact parity. |
| V1.x  | Same architecture, additive adapters | Autosave, multi-locale, inline visual editing, moderation queues, content fulfillment API, media derivatives, packaged extension registry, sandboxed plugin runner after ADR.                                                                      |
| Later | Opt-in or dependent on future seams  | Runtime schema builder that emits source patches, plugin marketplace, visual theme editor, multi-site content hub, provider-native edge KV cache, vector search.                                                                                   |

Interpretation of include as much as possible: design the full inventory now, ship V1 and V1.x in contiguous waves, and leave Later features behind adapters so they do not distort V1.

### 4.3 Non-goals

- No separately deployed CMS service.
- No runtime schema mutation in V1.
- No model-IR breaking change.
- No stored raw HTML content blocks.
- No arbitrary component trees from the database.
- No new SQL, search, storage, UI, or rich-text engine outside its sealed package.
- No direct provider SDK import in CMS.
- No provider credentials in documents, previews, editor config, generated manifests, or audit diffs.
- No raw file paths in media records; use storage keys.
- No public access to drafts.
- No preview token that grants access outside the referenced document and its render dependencies.
- No LLM inside framework runtime code.
- No AI prompt-driven runtime schema mutation.

## 5. Architecture

### 5.1 Package graph

CMS is a separate package. Arrows mean depends on.

```text
@kwiva/cms → @kwiva/admin
           → @kwiva/studio
           → @kwiva/ui-kit
           → @kwiva/core
           → @kwiva/data
           → @kwiva/http
           → @kwiva/ui
           → @kwiva/client
           → @kwiva/storage
           → @kwiva/search
           → @kwiva/jobs
           → @kwiva/events
           → @kwiva/mail

@kwiva/cli     → @kwiva/cms/manifest, @kwiva/cms/build
@kwiva/testing → @kwiva/cms/server
provider builds → generated artifacts only
```

Rules:

- `@kwiva/cms` is not a dependency of core, Studio, Admin, Cloud, AI, or any provider package.
- `@kwiva/cms` never imports `@kwiva/cli`, `@kwiva/cloud`, `@kwiva/neon`, or `@kwiva/cloudflare`.
- `@kwiva/cli` imports only pure `/manifest` and `/build` subpaths for deterministic generation.
- `@kwiva/testing` may import `@kwiva/cms/server` for boot-seam validation and controller registration.
- Provider build packages inject generated CMS source with `Bun.build({ files })`.
- Adding opaque CMS unit kinds to core is additive and engine-free.

### 5.2 Public subpaths

| Subpath              | Runtime            | Exports                                                                                                          | Rule                                                                             |
| -------------------- | ------------------ | ---------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| `@kwiva/cms`         | Browser and SSR    | Factories, collection helpers, admin panel registration helpers, authoring components, types                     | Browser-safe. No `node:*`, no `bun`, no DB, no secrets.                          |
| `@kwiva/cms/content` | Browser and server | Portable document IR, validation, transforms, block registry helpers, URL allowlist helpers                      | Pure and deterministic. No editor engine imports.                                |
| `@kwiva/cms/editor`  | Browser only       | Editor engine wrapper and editor components                                                                      | Sole owner of the approved rich-text editor engine import.                       |
| `@kwiva/cms/server`  | Server only        | Publishing service, revision service, preview tokens, importers, media references, audit sink, config validation | May use data, storage, jobs, events, mail, auth. No provider SDK.                |
| `@kwiva/cms/render`  | Browser and SSR    | Block renderers, metadata helpers, safe link handling, strict renderer                                           | Browser-safe. No editor engine.                                                  |
| `@kwiva/cms/build`   | Build time         | Deterministic codegen descriptors and asset descriptors                                                          | No runtime engine. Consumed by CLI and provider builds through generated output. |

### 5.3 File and artifact map

```text
packages/cms/
├── package.json
├── tsconfig.json
├── README.md
├── src/
│   ├── index.ts
│   ├── manifest/
│   │   ├── index.ts
│   │   ├── cms-manifest.ts
│   │   ├── descriptor-builders.ts
│   │   ├── merge.ts
│   │   └── validate.ts
│   ├── collections/
│   │   ├── index.ts
│   │   ├── define-cms-collection.ts
│   │   ├── collection-registry.ts
│   │   └── model-binding.ts
│   ├── fields/
│   │   ├── index.ts
│   │   └── define-cms-field.ts
│   ├── blocks/
│   │   ├── index.ts
│   │   ├── define-cms-block.ts
│   │   └── block-registry.ts
│   ├── content/
│   │   ├── index.ts
│   │   ├── portable-document.ts
│   │   ├── validate-document.ts
│   │   ├── url-allowlist.ts
│   │   └── transforms.ts
│   ├── editor/
│   │   ├── index.ts
│   │   ├── editor.tsx
│   │   ├── block-palette.tsx
│   │   ├── media-picker.tsx
│   │   └── paste-sanitizer.ts
│   ├── taxonomies/
│   │   ├── index.ts
│   │   └── define-cms-taxonomy.ts
│   ├── menus/
│   │   ├── index.ts
│   │   └── define-cms-menu.ts
│   ├── themes/
│   │   ├── index.ts
│   │   └── define-cms-theme.ts
│   ├── renderers/
│   │   ├── index.ts
│   │   ├── define-cms-renderer.ts
│   │   ├── strict-renderer.tsx
│   │   └── metadata.ts
│   ├── extensions/
│   │   ├── index.ts
│   │   ├── define-cms-extension.ts
│   │   ├── capability-manifest.ts
│   │   └── local-runner.ts
│   ├── importers/
│   │   ├── index.ts
│   │   ├── define-cms-importer.ts
│   │   ├── wordpress-wxr.ts
│   │   └── wordpress-rest.ts
│   ├── server/
│   │   ├── index.ts
│   │   ├── cms-config.ts
│   │   ├── controller.ts
│   │   ├── documents.ts
│   │   ├── revisions.ts
│   │   ├── publishing.ts
│   │   ├── preview-tokens.ts
│   │   ├── media-references.ts
│   │   └── audit.ts
│   ├── render/
│   │   ├── index.ts
│   │   ├── public-routes.ts
│   │   ├── feeds.ts
│   │   └── sitemap.ts
│   └── build/
│       ├── index.ts
│       └── asset-descriptor.ts
```

Generated app artifacts:

```text
src/.kwiva/cms.manifest.gen.ts
src/.kwiva/cms-content.gen.ts
src/.kwiva/cms-routes.gen.ts
src/.kwiva/cms-editor.gen.ts
src/.kwiva/cms.assets.gen.ts
src/.kwiva/entry.cms.tsx
src/.kwiva/entry.cms-editor.tsx
dist/cms.js
dist/cms.css
dist/cms-editor.js
```

### 5.4 Config section

Default file: `src/config/cms.ts`.

```ts
import { defineConfig } from "@kwiva/core";

export default defineConfig<CmsConfig>({
  enabled: true,
  authoring: {
    basePath: "/admin/cms",
    redirectAlias: "/cms",
    panel: "CmsAdminPanel",
    dashboardWidgets: true,
  },
  content: {
    defaultLocale: "en",
    locales: ["en"],
    revisionLimit: 50,
    autosave: false,
  },
  editor: {
    engine: "approved-editor-engine",
    allowedLinkProtocols: ["http:", "https:", "mailto:", "/"],
  },
  publishing: {
    mode: "draft-review-publish",
    requireApproval: true,
    allowScheduling: true,
  },
  preview: {
    enabled: true,
    tokenTtlMinutes: 30,
    requireAbility: "cms.preview",
  },
  media: {
    disk: "public",
    requireAltText: true,
    allowedMimeTypes: ["image/*", "application/pdf"],
  },
  rendering: {
    strictBlocks: true,
    emitRss: true,
    emitSitemap: true,
  },
});
```

Rules:

- One config section per file, matching ADR-0013.
- `enabled: false` is a true no-op.
- `authoring.panel` must be a generated or explicit Admin panel const.
- `editor.engine` is pinned in CM0 and sealed in CM3.
- `preview.requireAbility` is checked in addition to any Cloudflare Access protection.
- Missing or invalid config fails boot with an actionable error.

### 5.5 App-facing factories

All factories use convention-based naming. The const name is the identity and must end with the construct suffix. The first argument may be a model or taxonomy reference; that is not a string name argument.

```ts
// src/app/cms/collections/posts-cms-collection.ts
import { defineCmsCollection } from "@kwiva/cms";
import { Post } from "../../models/post";
import { CategoriesCmsTaxonomy } from "../taxonomies/categories-cms-taxonomy";

export const PostsCmsCollection = defineCmsCollection(Post, {
  title: "Posts",
  route: "/posts/:slug",
  fields: {
    title: { type: "text", required: true, searchable: true },
    excerpt: { type: "text", searchable: true },
    cover: { type: "media", imageOnly: true, requireAltText: true },
    body: { type: "document", blocks: "blog" },
  },
  taxonomies: [CategoriesCmsTaxonomy],
  publishing: {
    draftable: true,
    schedulable: true,
    revisionable: true,
  },
  seo: {
    titleFrom: "title",
    descriptionFrom: "excerpt",
    jsonLd: "article",
  },
});
```

```ts
// src/app/cms/blocks/callout-cms-block.ts
import { defineCmsBlock } from "@kwiva/cms";

export const CalloutCmsBlock = defineCmsBlock({
  label: "Callout",
  icon: "info",
  schema: {
    tone: { type: "enum", values: ["info", "warning", "success"] },
    title: { type: "text", required: true },
  },
  slots: ["children"],
});
```

Every factory has a `make:` target:

| Factory               | Suffix       | Folder                    | Generator                          |
| --------------------- | ------------ | ------------------------- | ---------------------------------- |
| `defineCmsCollection` | `Collection` | `src/app/cms/collections` | `kwiva make:cms-collection <Name>` |
| `defineCmsField`      | `Field`      | `src/app/cms/fields`      | `kwiva make:cms-field <Name>`      |
| `defineCmsBlock`      | `Block`      | `src/app/cms/blocks`      | `kwiva make:cms-block <Name>`      |
| `defineCmsTaxonomy`   | `Taxonomy`   | `src/app/cms/taxonomies`  | `kwiva make:cms-taxonomy <Name>`   |
| `defineCmsMenu`       | `Menu`       | `src/app/cms/menus`       | `kwiva make:cms-menu <Name>`       |
| `defineCmsTheme`      | `Theme`      | `src/app/cms/themes`      | `kwiva make:cms-theme <Name>`      |
| `defineCmsRenderer`   | `Renderer`   | `src/app/cms/renderers`   | `kwiva make:cms-renderer <Name>`   |
| `defineCmsExtension`  | `Extension`  | `src/app/cms/extensions`  | `kwiva make:cms-extension <Name>`  |
| `defineCmsImporter`   | `Importer`   | `src/app/cms/importers`   | `kwiva make:cms-importer <Name>`   |

### 5.6 Core records

```ts
export interface CmsManifest {
  readonly schemaVersion: 1;
  readonly collections: readonly CmsCollectionDescriptor[];
  readonly fields: readonly CmsFieldDescriptor[];
  readonly blocks: readonly CmsBlockDescriptor[];
  readonly taxonomies: readonly CmsTaxonomyDescriptor[];
  readonly menus: readonly CmsMenuDescriptor[];
  readonly themes: readonly CmsThemeDescriptor[];
  readonly renderers: readonly CmsRendererDescriptor[];
  readonly extensions: readonly CmsExtensionDescriptor[];
  readonly importers: readonly CmsImporterDescriptor[];
}

export interface CmsDocument {
  readonly schemaVersion: 1;
  readonly id: string;
  readonly collectionRef: string;
  readonly locale: string;
  readonly status: "draft" | "review" | "scheduled" | "published" | "archived";
  readonly revision: number;
  readonly slug: string;
  readonly path: string | null;
  readonly data: Readonly<Record<string, unknown>>;
  readonly body: CmsPortableDocument | null;
  readonly publishedAt: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface CmsPortableDocument {
  readonly schemaVersion: 1;
  readonly blocks: readonly CmsPortableBlock[];
}

export interface CmsPortableBlock {
  readonly key: string;
  readonly type: string;
  readonly props: Readonly<Record<string, unknown>>;
  readonly children?: readonly CmsPortableBlock[];
  readonly marks?: readonly string[];
}

export interface CmsRevision {
  readonly id: string;
  readonly documentId: string;
  readonly revision: number;
  readonly documentHash: string;
  readonly createdBy: string;
  readonly createdAt: string;
  readonly note: string | null;
}

export interface CmsPreviewToken {
  readonly id: string;
  readonly documentId: string;
  readonly revision: number;
  readonly tokenHash: string;
  readonly expiresAt: string;
  readonly createdBy: string;
}
```

CMS documents are immutable by revision. Updates create new revisions. Corrections never mutate published history.

### 5.7 Structured content model

V1 block set:

- Paragraph.
- Heading.
- Blockquote.
- Ordered and unordered lists.
- List item.
- Link.
- Bold and italic marks.
- Inline code.
- Code block.
- Image with media reference, alt text, caption, and alignment.
- Gallery.
- Divider.
- Callout.
- Table.
- Embed with provider allowlist.
- Custom blocks from `defineCmsBlock`.

Rules:

- No raw HTML block in V1.
- URL protocols are allowlisted from config.
- Media references point through `@kwiva/storage`; no arbitrary paths.
- Unknown block types fail closed with a safe placeholder in development and an omission in production when `strictBlocks: true`.
- Editor output is validated before save and again before render.
- Renderers register by block type and schema version.
- Portable documents round-trip deterministically through editor → JSON → validator → renderer.

### 5.8 Discovery and routing

Add opaque unit kinds to `packages/core/src/app/discover.ts`:

```text
cmsCollections
cmsFields
cmsBlocks
cmsTaxonomies
cmsMenus
cmsThemes
cmsRenderers
cmsExtensions
cmsImporters
```

Add matching additive arrays and opaque interfaces to `packages/core/src/app/define-app.ts`. No `@kwiva/cms` import in core.

`packages/testing/src/boot/boot-app-root.ts` does the real wiring:

1. Validate `config.cms`.
2. Load discovered CMS units.
3. Build `cmsManifest` with an explicit option taking precedence over discovery.
4. Register the CMS Admin panel through `@kwiva/admin/server`.
5. Create the CMS controller through `@kwiva/cms/server`.
6. Register generated authoring and public additive pages.
7. Keep `enabled: false` a true no-op.

CLI codegen emits concrete additive pages through `definePage(path, ...)`. Route matching does not depend on a new splat feature.

### 5.9 Security model

1. **Shell guard:** CMS authoring requires `cms.access` and the Admin panel guard.
2. **Abilities:** the following abilities are checked server-side:
   - `cms.collection.view`
   - `cms.document.view`
   - `cms.document.create`
   - `cms.document.update`
   - `cms.document.delete`
   - `cms.document.restore`
   - `cms.document.submitReview`
   - `cms.document.publish`
   - `cms.document.unpublish`
   - `cms.preview`
   - `cms.media.view`
   - `cms.media.upload`
   - `cms.media.delete`
   - `cms.taxonomy.manage`
   - `cms.menu.manage`
   - `cms.extension.install`
   - `cms.import.run`
3. **Drafts:** drafts are never public. Public routes query only published documents.
4. **Preview tokens:** hashed at rest, short-lived, revision-scoped, revocable, and checked against `cms.preview`.
5. **Preview scope:** a token grants access only to the referenced document and its render dependencies.
6. **Cloud preview:** Cloudflare Access may protect preview hostnames, but it does not replace Kwiva abilities.
7. **Publishing:** scheduled publish jobs are idempotent by document ID plus revision.
8. **Revisions:** author and timestamp are stored; diffs redact guarded fields.
9. **Sanitization:** paste sanitization in the editor and server validation both run. URL protocols are allowlisted.
10. **Media:** uploads use signed URLs through `@kwiva/storage`. Deletion checks references and soft-deletes by default.
11. **Taxonomy and menus:** mutations are ability-gated and audited. Menu builders reject cycles.
12. **Importers:** dry-run first; writes are idempotent and rollbackable; external HTML is quarantined and sanitized.
13. **Extensions:** capability manifests deny network, filesystem, and DB access by default.
14. **No provider access:** CMS never calls Neon or Cloudflare management APIs and never reads provider credentials.
15. **No secrets in content:** generated editor config, documents, previews, and audit rows contain no credentials or connection strings.

### 5.10 Data flow

```text
defineCms* units under default folders
  → cms.manifest.gen.ts
  → CLI codegen
      ├─ Admin panel and resource descriptors
      ├─ editor schema and validation schemas
      ├─ public route descriptors
      ├─ FTS descriptors
      ├─ media and taxonomy descriptors
      └─ asset manifests
  → shared boot seam
  → CMS controller + Admin panel + public pages
  → structured document service
      ├─ validate
      ├─ revision
      ├─ preview
      ├─ schedule
      ├─ publish
      └─ render
```

CMS uses Admin for authoring composition, Studio for generated screen primitives, Data for persistence and FTS, Storage for media, Jobs for scheduled and import work, Events for lifecycle hooks, and Mail for notification adapters.

### 5.11 Deployment-target parity

- Dev writes generated modules to `src/.kwiva/`.
- `@kwiva/neon/build` and `@kwiva/cloudflare/build` inject the same generated source with `Bun.build({ files })`.
- Public route descriptors are generated, not discovered at runtime.
- Asset URLs come from the CMS asset manifest, never from disk paths.
- Preview tokens work in every target because they are app-level signed records, not provider-native secrets.
- Editor chunks are emitted separately from public chunks.
- FTS uses `@kwiva/data` and remains Postgres-first on Neon and over Hyperdrive on Cloudflare.
- A parity test compares dev-emitted manifest text with injected cloud source.
- Cold-start and size budgets include the CMS manifest and public renderer chunk.

## 6. Maximal feature inventory

Every item below is in scope for at least one wave. Bracketed labels show the target tier and wave.

### 6.1 Collections and schema

- [ ] `defineCmsCollection` with model reference, fields, route, taxonomies, and publishing options [V1/CM1]
- [ ] `defineCmsField` for custom field descriptors [V1/CM1]
- [ ] Generated content model mapping [V1/CM1]
- [ ] Generated validation schemas [V1/CM1]
- [ ] Generated editor schemas [V1/CM1]
- [ ] Generated Admin resources for each collection [V1/CM2]
- [ ] Code-defined default and named views [V1/CM2]
- [ ] Runtime schema draft to source patch [Later/CM7 seam]
- [ ] Runtime schema registry [Later]

### 6.2 Authoring and document lifecycle

- [ ] Document list, create, edit, and detail screens [V1/CM2]
- [ ] Draft, review, scheduled, published, and archived states [V1/CM2]
- [ ] Explicit save with optimistic concurrency [V1/CM2]
- [ ] Revision list, diff, and restore [V1/CM2]
- [ ] Publish and unpublish [V1/CM2]
- [ ] Scheduled publishing through jobs [V1/CM2]
- [ ] Review queue and submit-for-review action [V1.x/CM6]
- [ ] Autosave to drafts [V1.x/CM6]
- [ ] Moderation workflow with reviewer queues [V1.x/CM6]

### 6.3 Structured editor and blocks

- [ ] Portable document IR stored as JSON [V1/CM3]
- [ ] Editor engine wrapper behind `@kwiva/cms/editor` [V1/CM3]
- [ ] Base text, list, link, code, quote, and divider blocks [V1/CM3]
- [ ] Image gallery, callout, table, and allowlisted embed blocks [V1/CM3]
- [ ] `defineCmsBlock` and custom block registry [V1/CM3]
- [ ] Slash palette, inline toolbar, link chooser, and media picker [V1/CM3]
- [ ] Paste sanitization and URL protocol allowlist [V1/CM3]
- [ ] Unknown-block fallback and strict renderer [V1/CM3]
- [ ] Inline visual editing on public pages [V1.x/CM6]

### 6.4 Preview and publishing

- [ ] Signed preview tokens with TTL [V1/CM4]
- [ ] Revision-scoped preview route [V1/CM4]
- [ ] Preview token revocation [V1/CM4]
- [ ] Cloudflare Access-compatible preview hostname integration [V1/CM7]
- [ ] Idempotent scheduled publishing [V1/CM2]
- [ ] Publish audit rows [V1/CM2]

### 6.5 Media, taxonomy, menus, and search

- [ ] Media library through `@kwiva/storage` disks [V1/CM4]
- [ ] Signed upload URLs [V1/CM4]
- [ ] Required alt text for images [V1/CM4]
- [ ] Media usage registry and soft delete [V1/CM4]
- [ ] `defineCmsTaxonomy` and term management [V1/CM4]
- [ ] Category and tag routes [V1/CM5]
- [ ] `defineCmsMenu` and menu builder [V1/CM4]
- [ ] Menu cycle detection [V1/CM4]
- [ ] Postgres FTS through `@kwiva/data` [V1/CM4]
- [ ] Collection and taxonomy search filters [V1/CM4]
- [ ] Media derivatives through jobs [V1.x/CM6]
- [ ] Vector search [Later]

### 6.6 Public rendering and themes

- [ ] Generated public routes from collection descriptors [V1/CM5]
- [ ] `defineCmsTheme` and theme tokens [V1/CM5]
- [ ] `defineCmsRenderer` and block render registry [V1/CM5]
- [ ] Strict block rendering [V1/CM5]
- [ ] SEO metadata, canonical URLs, Open Graph, and JSON-LD [V1/CM5]
- [ ] RSS feed [V1/CM5]
- [ ] Sitemap [V1/CM5]
- [ ] Blog, marketing, and portfolio starter templates [V1/CM5]
- [ ] Edge-cache-friendly headers [V1/CM5]
- [ ] Visual theme editor [Later]

### 6.7 Extensions and importers

- [ ] `defineCmsExtension` with capability manifest [V1/CM6]
- [ ] Trusted app-local extension runner [V1/CM6]
- [ ] Capability denial tests [V1/CM6]
- [ ] `defineCmsImporter` [V1/CM6]
- [ ] WordPress WXR importer [V1/CM6]
- [ ] WordPress REST API importer [V1/CM6]
- [ ] Dry-run report [V1/CM6]
- [ ] Media download queue [V1/CM6]
- [ ] Author and taxonomy mapping [V1/CM6]
- [ ] Rollback archive [V1/CM6]
- [ ] Sandboxed Worker runner [Later]
- [ ] Plugin marketplace [Later]

### 6.8 Tooling, AI, Cloud, and parity

- [ ] `kwiva cms:validate` [V1/CM7]
- [ ] `kwiva cms:preview` [V1/CM7]
- [ ] `kwiva cms:publish` [V1/CM7]
- [ ] `kwiva cms:import` [V1/CM7]
- [ ] Deterministic CMS context for AI Builder [V1/CM7]
- [ ] AI Builder emits CMS factories as reviewed patches [V1/CM7]
- [ ] Cloud preview integration through protected deployment URLs [V1/CM7]
- [ ] Content fulfillment API for mobile apps [V1.x/CM7]
- [ ] Multi-site content hub [Later]

## 7. Wave plan

Each wave ends with a green local gate, a small changeset, and no provider-management surface. Commit after each listed commit point.

### CM0 — Confirm decisions and spikes

**Files:** no runtime source changes. Update this plan and `docs/framework/adr/` only after decisions are recorded.

**Consumes:** EmDash research, Studio plan, Admin plan, ADR-0009, ADR-0013, ADR-0020, ADR-0022, Cloud and AI Builder plans.

**Produces:** written decisions that unblock CM1.

- [ ] **Step 1: Confirm package placement.** Studio is in-built and opt-in; Admin and CMS are separately installed packages.
- [ ] **Step 2: Confirm authoring base path.** Use `/admin/cms` with `/cms` as a redirect alias.
- [ ] **Step 3: Confirm code-first schema.** Runtime schema mutation is out of scope for V1.
- [ ] **Step 4: Confirm document IR.** Store structured JSON; never raw HTML.
- [ ] **Step 5: Pin the editor engine and version.** Add the exact package to CM3 engine owners.
- [ ] **Step 6: Pin the sanitizer or validation approach.** Record whether a library is used and where it is sealed.
- [ ] **Step 7: Decide locale scope.** Single locale in V1; multi-locale in V1.x.
- [ ] **Step 8: Decide autosave scope.** Explicit save in V1; autosave in V1.x.
- [ ] **Step 9: Confirm extension model.** App-local trusted runner in V1; sandbox only after ADR.
- [ ] **Step 10: Confirm package names and subpaths.** Use `@kwiva/cms@0.0.1` with `.`, `/content`, `/editor`, `/server`, `/render`, and `/build`.
- [ ] **Step 11: Resolve ADR numbering.** Allocate the next free contiguous block.
- [ ] **Step 12: Commit the decision record.**

```bash
git add docs/features/cms.md docs/framework/adr
git commit -m "docs(cms): confirm content platform scope and decisions"
```

**Gate:** decisions are recorded and no open question blocks CM1.

### CM1 — Contracts, manifest, collections, and generators

**Files:**

- Create `packages/cms/package.json`, `tsconfig.json`, `README.md`.
- Create all domain folders from section 5.3 with `index.ts`.
- Modify `packages/core/src/app/discover.ts` and `define-app.ts`.
- Modify `packages/cli/src/make/registry.ts`, `generator.ts`, and `templates.ts`.
- Modify `test/functionality/engine-imports.test.ts` baselines only after engines are pinned.
- Modify `test/functionality/graph.test.ts` and `barrel-surface.test.ts` baselines.
- Modify `docs/framework/06-package-map.md` and `docs/framework/07-feature-catalog.md`.

**Interfaces:**

- Consumes: model references, generator conventions, core opaque unit seams.
- Produces: `CmsManifest` schema version 1, nine factories, nine generators.

- [ ] **Step 1: Scaffold the package** with all subpaths and domain folders.
- [ ] **Step 2: Implement manifest types and builders** with deterministic sorting and dedupe.
- [ ] **Step 3: Implement `validateCmsManifest`** and export it from `@kwiva/cms/manifest`.
- [ ] **Step 4: Add opaque core unit kinds** for all nine CMS construct types. Do not import CMS in core.
- [ ] **Step 5: Add the nine factories** with suffix validation and frozen return values.
- [ ] **Step 6: Add the nine CLI generator targets** using existing generator helpers.
- [ ] **Step 7: Implement collection-to-model reference validation.** Unknown references fail codegen with an actionable error.
- [ ] **Step 8: Implement generated content model mapping** without changing the IR core shape.
- [ ] **Step 9: Implement editor schema derivation** from collection fields and registered blocks.
- [ ] **Step 10: Add graph, barrel, and engine baseline entries.**
- [ ] **Step 11: Write tests** for identity, suffix validation, duplicate refs, unknown model refs, deterministic manifest, and schema derivation.
- [ ] **Step 12: Run gates.**

```bash
bun test packages/cms packages/cli
bun run typecheck
bun test test/functionality/ --path-ignore-patterns="archive"
bun run ci
```

- [ ] **Step 13: Add the changeset** and commit.

```bash
git add packages/cms packages/core packages/cli test/functionality docs/framework .changeset
git commit -m "feat(cms): add content contracts manifest and generators"
```

**DoD:** a collection compiles into deterministic manifest, model mapping, and editor schema without changing the model IR.

### CM2 — Authoring panel, documents, revisions, and publishing

**Files:**

- Modify `packages/cms/src/server/`, `collections/`, and CLI codegen.
- Modify `packages/testing/src/boot/boot-app-root.ts`.
- Modify fixture app under `examples/`.

- [ ] **Step 1: Implement `validateCmsConfig`** in `@kwiva/cms/server`.
- [ ] **Step 2: Register the CMS Admin panel** through `@kwiva/admin/server`.
- [ ] **Step 3: Implement `createCmsController`** with ability checks.
- [ ] **Step 4: Generate `cms.manifest.gen.ts`, `cms-content.gen.ts`, and admin panel descriptors.**
- [ ] **Step 5: Extend the boot seam** with `cmsManifest`, validate config, mount controller, and register generated pages.
- [ ] **Step 6: Add document list, create, edit, and detail screens.**
- [ ] **Step 7: Implement status model:** draft, review, scheduled, published, archived.
- [ ] **Step 8: Implement explicit save with optimistic revision checks.**
- [ ] **Step 9: Implement revision creation, list, diff, and restore.**
- [ ] **Step 10: Implement publish and unpublish.**
- [ ] **Step 11: Implement scheduling through `@kwiva/jobs`** with idempotency keys.
- [ ] **Step 12: Add audit rows** and guarded-field redaction.
- [ ] **Step 13: Write tests** for unauthorized publish, revision races, restore, scheduler idempotence, and audit redaction.
- [ ] **Step 14: Run gates and commit.**

```bash
bun test packages/cms packages/admin packages/jobs packages/testing
bun run ci
git add packages/cms packages/admin packages/cli packages/testing examples .changeset
git commit -m "feat(cms): add authoring revisions and publishing"
```

**DoD:** an editor can draft, revise, schedule, publish, and restore content with audit.

### CM3 — Structured editor and blocks

- [ ] **Step 1: Implement `@kwiva/cms/content` portable IR types and validators.**
- [ ] **Step 2: Implement `@kwiva/cms/editor` wrapper** around the pinned editor engine.
- [ ] **Step 3: Add base text, list, link, code, quote, and divider blocks.**
- [ ] **Step 4: Add image gallery, callout, table, and allowlisted embed blocks.**
- [ ] **Step 5: Implement `defineCmsBlock` and block registry.**
- [ ] **Step 6: Add slash palette, inline toolbar, link chooser, and media picker.**
- [ ] **Step 7: Add paste sanitization and URL protocol allowlist.**
- [ ] **Step 8: Add unknown-block fallback and strict renderer behavior.**
- [ ] **Step 9: Seal editor and sanitizer engine imports** in the correct subpaths.
- [ ] **Step 10: Separate editor entry and asset manifest** from public renderer assets.
- [ ] **Step 11: Write XSS, protocol, unknown-block, and round-trip tests.**
- [ ] **Step 12: Run gates and commit.**

```bash
bun test packages/cms
bun run ci
git add packages/cms packages/cli test/functionality .changeset
git commit -m "feat(cms): add structured editor and block registry"
```

**DoD:** editor output validates, renders, and survives save/load without raw HTML.

### CM4 — Preview, media, taxonomies, menus, and search

- [ ] **Step 1: Implement preview token creation, hashing, TTL, and revocation.**
- [ ] **Step 2: Add preview route with revision-scoped loading.**
- [ ] **Step 3: Enforce `cms.preview` in addition to token validity.**
- [ ] **Step 4: Add media library screens** using `@kwiva/storage`.
- [ ] **Step 5: Add signed upload URLs and allowed MIME checks.**
- [ ] **Step 6: Enforce required alt text for images.**
- [ ] **Step 7: Add media usage registry and soft delete.**
- [ ] **Step 8: Implement `defineCmsTaxonomy` and term management.**
- [ ] **Step 9: Implement `defineCmsMenu` and menu builder with cycle detection.**
- [ ] **Step 10: Wire FTS through `@kwiva/data` additive search configuration.**
- [ ] **Step 11: Add collection and taxonomy search filters.**
- [ ] **Step 12: Write preview leak, expiry, media reference, taxonomy reassignment, menu cycle, and FTS tests.**
- [ ] **Step 13: Run gates and commit.**

```bash
bun test packages/cms packages/storage packages/data
bun run ci
git add packages/cms packages/cli examples .changeset
git commit -m "feat(cms): add preview media taxonomy menu and search"
```

**DoD:** preview is safe; media, taxonomy, menu, and search flows work end to end.

### CM5 — Public rendering, themes, SEO, feeds, and sitemap

- [ ] **Step 1: Implement `defineCmsTheme` and theme token mapping.**
- [ ] **Step 2: Implement `defineCmsRenderer` and render registry.**
- [ ] **Step 3: Generate public routes from collection descriptors.**
- [ ] **Step 4: Add strict block rendering with safe unknown-block handling.**
- [ ] **Step 5: Add metadata, canonical URL, Open Graph, and JSON-LD helpers.**
- [ ] **Step 6: Add RSS generation.**
- [ ] **Step 7: Add sitemap generation.**
- [ ] **Step 8: Add blog, marketing, and portfolio starter templates.**
- [ ] **Step 9: Add cache headers compatible with Cloudflare Static Assets and edge policies.**
- [ ] **Step 10: Write route generation, renderer mapping, malformed document, canonical validation, feed, and sitemap tests.**
- [ ] **Step 11: Run gates and commit.**

```bash
bun test packages/cms packages/ui examples
bun run ci
git add packages/cms packages/cli examples .changeset
git commit -m "feat(cms): add public rendering themes and feeds"
```

**DoD:** a generated site renders public content from CMS documents with safe metadata and feeds.

### CM6 — Extensions, importers, and V1.x authoring adapters

- [ ] **Step 1: Implement `defineCmsExtension` with capability manifest.**
- [ ] **Step 2: Implement trusted app-local extension runner.**
- [ ] **Step 3: Add capability denial tests for network, filesystem, and DB access.**
- [ ] **Step 4: Implement `defineCmsImporter`.**
- [ ] **Step 5: Add WordPress WXR importer.**
- [ ] **Step 6: Add WordPress REST API importer.**
- [ ] **Step 7: Add dry-run report before writes.**
- [ ] **Step 8: Add media download queue, author mapping, taxonomy mapping, and idempotency.**
- [ ] **Step 9: Add rollback archive.**
- [ ] **Step 10: Add autosave to drafts, review queue, multi-locale foundation, and media derivative seam as V1.x adapters.**
- [ ] **Step 11: Run gates and commit.**

```bash
bun test packages/cms packages/jobs
bun run ci
git add packages/cms examples .changeset
git commit -m "feat(cms): add extensions importers and v1x adapters"
```

**DoD:** an extension cannot exceed declared capabilities; WordPress export imports safely in dry-run and apply modes.

### CM7 — Tooling, AI Builder, Cloud, and parity

- [ ] **Step 1: Add `kwiva cms:validate`.**
- [ ] **Step 2: Add `kwiva cms:preview`.**
- [ ] **Step 3: Add `kwiva cms:publish`.**
- [ ] **Step 4: Add `kwiva cms:import`.**
- [ ] **Step 5: Expose deterministic CMS context to AI Builder through generated manifests only.**
- [ ] **Step 6: Allow AI Builder to generate CMS factories and templates as reviewed patches.**
- [ ] **Step 7: Do not allow prompt-driven runtime schema mutation.**
- [ ] **Step 8: Wire Cloud preview so protected preview URLs can load CMS preview tokens.**
- [ ] **Step 9: Add content fulfillment API descriptors as a V1.x seam.**
- [ ] **Step 10: Test patch validation, context redaction, and preview integration.**
- [ ] **Step 11: Emit identical generated CMS source in dev, Neon, and Cloudflare builds.**
- [ ] **Step 12: Add parity tests comparing dev and injected manifest text.**
- [ ] **Step 13: Run gates and commit.**

```bash
bun test packages/cms packages/cli packages/testing
bun run ci
git add packages/cms packages/cli packages/testing docs .changeset
git commit -m "feat(cms): add tooling ai cloud seams and parity"
```

**DoD:** AI-generated CMS changes follow the same patch, validation, preview, and approval flow as human changes.

### CM8 — Hardening and release

- [ ] **Step 1: Accessibility pass on editor and authoring UI.**
- [ ] **Step 2: Add performance budgets for editor chunk and public render.**
- [ ] **Step 3: Verify editor engine is absent from public renderer bundle unless visual editing is explicitly enabled.**
- [ ] **Step 4: Verify no editor engine, sanitizer, parser, secrets, absolute paths, or provider management calls leak into server-critical bundles.**
- [ ] **Step 5: Check generated source determinism across repeated builds.**
- [ ] **Step 6: Update all docs, package map, feature catalog, project structure, ADRs, and changesets.**
- [ ] **Step 7: Run full CI and commit.**

```bash
bun run ci
git add packages/cms packages/cli docs .changeset
git commit -m "feat(cms): complete hardening docs and release"
```

**DoD:** green full gate and a deployed fixture app with working authoring and public rendering.

## 8. Verification matrix

```bash
bun test packages/cms
bun test packages/admin
bun test packages/studio
bun test packages/cli
bun test packages/testing
bun run typecheck
bun test test/functionality/ --path-ignore-patterns="archive"
bun run ci
```

Required E2E checks:

- [ ] Draft is not publicly reachable.
- [ ] Preview token expires and is revision-scoped.
- [ ] Preview token cannot read unrelated documents.
- [ ] Published document renders through generated public route.
- [ ] Revision restore creates a new revision rather than mutating history.
- [ ] Unknown block does not crash production render.
- [ ] XSS payloads and `javascript:` URLs are rejected.
- [ ] Media deletion with live references fails or soft-deletes.
- [ ] Scheduled publish is idempotent.
- [ ] Taxonomy and menu mutations are audited.
- [ ] Menu cycle is rejected.
- [ ] Extension capability denial is enforced.
- [ ] WordPress importer dry-run reports before writing.
- [ ] WordPress importer apply is idempotent and rollbackable.
- [ ] Dev-generated CMS artifacts match provider-injected artifacts.
- [ ] Editor engine appears only in the editor chunk.
- [ ] No provider credentials appear in generated artifacts or audit rows.

## 9. Documentation and release updates

- [ ] `docs/framework/06-package-map.md`: add `@kwiva/cms`, its subpaths, ownership, engine seals, and dependency edges.
- [ ] `docs/framework/07-feature-catalog.md`: add all CMS factories with suffixes, folders, and generators.
- [ ] `docs/framework/project-structure.md`: add `src/app/cms/*` and `src/config/cms.ts`.
- [ ] `docs/features/studio.md`: link to CMS and state that Studio is the in-built opt-in engine underneath Admin/CMS.
- [ ] `docs/features/admin.md`: link to CMS as a consumer of Admin panels.
- [ ] `docs/features/cloud.md`: state that Cloud deploys apps containing CMS but does not host CMS authoring.
- [ ] `docs/features/ai-builder.md`: add CMS descriptors to the allowed generation catalog and keep runtime schema mutation forbidden.
- [ ] `packages/cms/README.md`: package overview and quick start.
- [ ] Changesets for `core`, `cli`, `testing`, `admin`, and new `cms`.

## 10. ADRs to add

Allocate these from the next free contiguous block after CM0 resolves numbering. The numbers below are planning labels only.

- `ADR — Kwiva CMS product boundary`
- `ADR — Structured content document IR`
- `ADR — Code-first CMS collections and schema patch path`
- `ADR — CMS revision preview and publishing model`
- `ADR — CMS editor and sanitizer engines`
- `ADR — CMS media taxonomy and menu descriptors`
- `ADR — CMS extension capability model`
- `ADR — CMS public rendering and generated routes`

## 11. Risks and mitigations

| Risk                                        | Mitigation                                                    |
| ------------------------------------------- | ------------------------------------------------------------- |
| Runtime schema builder undermines frozen IR | Code-first V1; source-patch workflow later                    |
| Rich text becomes stored HTML               | Portable document IR and validation                           |
| XSS through blocks or links                 | Sanitizer, protocol allowlist, strict renderer                |
| Preview leaks unpublished data              | Signed, hashed, short-lived, revision-scoped tokens           |
| Publishing races                            | Optimistic revision numbers and idempotent jobs               |
| Editor bundle bloats public pages           | Separate editor entry and asset manifest                      |
| Media orphaning or accidental deletion      | Usage registry and soft delete                                |
| Importer corrupts content                   | Dry-run, idempotency, rollback archive                        |
| Plugin escape                               | Capability manifests, trusted local runner, later sandbox ADR |
| Deployment drift                            | Deterministic generated artifacts and parity tests            |
| Multi-locale scope grows too early          | Single locale V1; adapters for V1.x                           |
| Schema builder pressure from AI Builder     | AI emits patches; no runtime schema mutation                  |

## 12. Open decisions

- [ ] Exact rich-text editor engine and package version.
- [ ] Whether Portable Text-compatible libraries are adopted or Kwiva defines its own IR.
- [ ] Exact sanitizer package or custom validator.
- [ ] Single-locale V1 versus basic multi-locale V1.
- [ ] Whether autosave is V1 or V1.x.
- [ ] Whether embeds are allowed in V1 and which providers are allowlisted.
- [ ] When to approve a sandboxed plugin runner.
- [ ] Whether schema builder ever mutates runtime schema or only emits source patches.
- [ ] Final `/admin/cms` versus `/cms` primary authoring route.
- [ ] Final ADR numbers after global allocation.

## 13. Final definition of done

CMS is complete when all of the following are true:

1. `@kwiva/cms` is a separately installed package with `.`, `/content`, `/editor`, `/server`, `/render`, and `/build` subpaths.
2. Studio remains in-built and opt-in; Admin and CMS are separate packages.
3. Every public CMS construct has a `defineX` factory and a `kwiva make:*` generator.
4. The CMS manifest is deterministic, validated, and additive-only.
5. Collections are code-first and do not change the model IR core shape.
6. Structured documents are stored as versioned JSON and never as raw HTML.
7. Draft, preview, scheduling, publishing, and revision flows are covered by ability, tenancy, audit, and redaction tests.
8. Public rendering is strict, escaped, allowlisted, and covered by route and renderer tests.
9. Media, taxonomies, menus, FTS, feeds, and sitemap work through existing Kwiva packages.
10. Extensions enforce capability manifests; importers are dry-run first and rollbackable.
11. Dev, Neon, and Cloudflare builds inject identical generated CMS artifacts.
12. Documentation, package map, feature catalog, project structure, ADRs, and changesets are updated.
13. `bun run ci` is green.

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
