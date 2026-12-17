# Kwiva CMS Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build Kwiva CMS as a separately installed, EmDash-like content platform for Kwiva apps, with a WordPress-scale, source-defined extension ecosystem. It combines structured content, visual authoring, drafts, revisions, scheduling, signing and preview, media, taxonomies, menus, search, SEO, feeds, themes, importers, and extension families spanning authoring, forms, SEO, performance, commerce, payments, memberships, community, events, booking, LMS, support, marketing, analytics, security, privacy, backup, operations, localization, and developer tooling while staying inside Kwiva’s `defineX`, frozen model IR, engine-seal, generated-manifest, and deployment-parity guarantees.

**Architecture:** Add `@kwivajs/cms` as a separate package with root, `/content`, `/editor`, `/server`, `/render`, and `/build` subpaths. CMS collections are declared with `defineX` factories and compiled by the CLI into a deterministic `CmsManifest`, Panel descriptors, structured editor schemas, public route descriptors, and asset manifests. WordPress-equivalent features are grouped into separately installed `@kwivajs/cms-*` family packages built on `@kwivajs/cms-extension-kit`; each extension declares a capability manifest and is compiled into additive routes, Panel pages, jobs, assets, and event handlers. External SDKs stay in sealed provider adapter packages. CMS uses `@kwivajs/panel` for the authoring panel and its generated/curated screen engine, `@kwivajs/ui-kit` for visual components, `@kwivajs/data` for persistence and Postgres FTS, `@kwivajs/storage` for media, and `@kwivajs/jobs` for scheduling and import work. It never owns SQL, file bytes, provider SDKs, or a hosted control plane.

**Tech Stack:** Bun 1.4.0, strict TypeScript, `@kwivajs/panel` as the separately installed back-office package, `@kwivajs/ui-kit` as the sole visual layer, `@kwivajs/cms-extension-kit` as the extension contract package, first-party `@kwivajs/cms-*` family packages, sealed `@kwivajs/payments-*`, `@kwivajs/shipping-*`, `@kwivajs/tax-*`, `@kwivajs/sms-*`, `@kwivajs/push-*`, and `@kwivajs/analytics-*` adapters, `@kwivajs/core` model IR, `@kwivajs/data` JSON persistence and Postgres FTS, `@kwivajs/storage` signed media URLs, `@kwivajs/jobs` scheduling and importers, `@kwivajs/events` lifecycle hooks, `@kwivajs/ui-kit` visual components, and functionality gates under `test/functionality/`.

**Spec:**

- `docs/features/panel.md`
- `docs/features/panel.md`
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

**Document map:** This file covers the separately installed CMS package and its WordPress-scale extension families. See `docs/features/panel.md` for the single Panel package that hosts CMS authoring and extension panels, `docs/features/ui-kit.md` for its visual layer, `docs/features/cloud.md` for the hosted control plane that applies descriptor-only edge and security policy, and `docs/features/ai-builder.md` for the Lovable-like app builder that may generate reviewed extension patches.

**Audience and outcome:** This plan is for framework and package maintainers. After implementation, an app installs `@kwivajs/cms`, enables `src/config/cms.ts`, declares collections, blocks, taxonomies, menus, themes, and extensions with `defineX` factories, and gets a content authoring panel at `/panel/cms` plus generated public routes. Editors can draft, preview, schedule, publish, and revise structured content without HTML storage. Apps can opt into WordPress-equivalent extension families such as commerce, forms, memberships, SEO, analytics, security, and backups. Developers get deterministic artifacts that work in Bun, Neon Functions, and Cloudflare Workers, with provider SDKs sealed outside CMS and extension bundles.

## Global Constraints

- Runtime and package manager are Bun 1.4.0. Use `bun install`, `bun test`, and `bun x`.
- Panel is a separately installed, opt-in package. CMS consumes its generated and curated screen engine through `@kwivajs/panel`. CMS is a separate installed package and is never merged into framework core.
- `@kwivajs/cms` depends on `@kwivajs/panel` and `@kwivajs/ui-kit` for authoring panels and does not reimplement panel, table, or form infrastructure.
- App code imports only `@kwivajs/*`. `@base-ui/react`, Phosphor, Tailwind, React, Elysia, Eden, TanStack Query, Kysely, PGLite, Bun.SQL, evlog, Keyv, files-sdk, rich-text editor, sanitizer, XML/ZIP parser, and MCP SDK imports stay in their owning packages.
- Every public app-facing construct ships as a `defineX` factory plus a `kwiva make:<construct>` generator. The const name is the identity and uses the required suffix.
- The `@kwivajs/*` package dependency graph is strictly acyclic. `@kwivajs/core` has zero `@kwivajs/*` dependencies. No package depends on `@kwivajs/cli`.
- The model IR is frozen and additive-only. `MODEL_IR_VERSION` remains `1`. CMS consumes model references and additive search configuration; it does not change the core IR shape in V1.
- Configuration uses one `defineConfig` file per section under `src/config/`, with file name equal to the section key.
- Public barrel exports are additive-only. Existing symbols are never removed or renamed in additive work.
- New source files are at most 400 lines. New non-test functions are at most 80 lines. Baselines may only shrink.
- Every domain folder under `packages/*/src/` has an `index.ts`.
- Logging in framework runtime code goes through `@kwivajs/core`’s logger. Do not add ad-hoc `console.log`.
- Generated source contains no timestamps, absolute local paths, credentials, connection strings, provider tokens, private keys, raw production rows, or provider management calls.
- CMS does not own SQL. Transactional content and revision rows live through `@kwivajs/data` models.
- CMS does not own file bytes. Media lives through `@kwivajs/storage` disks.
- CMS does not own deployment. Kwiva Cloud deploys apps that contain CMS.
- WordPress parity is an extension catalog, not a plugin upload mechanism. CMS never executes database-uploaded plugin code.
- Every CMS extension is an installed package or subpath with a capability manifest. Undeclared capabilities are denied at codegen and at runtime.
- Extension packages compose existing `@kwivajs/*` packages. They never import raw SQL, provider SDKs, provider management APIs, `bun`, arbitrary filesystem APIs, or client secrets.
- Disabled extensions contribute no routes, Panel pages, widgets, jobs, event handlers, assets, migrations, or server handlers.
- CMS does not add an LLM or sampling call to framework runtime code. AI Builder may generate CMS source patches through the Cloud-side builder service.
- V1 stores structured content as versioned JSON, never serialized HTML.
- V1 schemas are code-first. Runtime schema mutation is out of scope and requires an ADR amendment.
- Every draft, preview, publish, media, taxonomy, menu, extension, and import operation is authorized on the server. UI hiding is cosmetic only.
- Public rendering escapes all untrusted values, validates block structures, and allowlists URL protocols.

---

## 0. Product boundary

Kwiva CMS is an optional content layer inside a Kwiva app. Its authoring UI is a Panel mounted at `/panel/cms` by default, with `/cms` generated as a redirect alias. Its public output is rendered by generated routes from the same app.

CMS is not any of the following:

- A separately deployed CMS service.
- A hosted control plane. That is Kwiva Cloud.
- The Panel surface itself. `@kwivajs/panel` provides the generated and curated back-office screens; CMS only adds authoring routes and descriptors.
- A runtime page builder that stores arbitrary component trees from the database.
- A raw HTML page builder.
- A provider database console. Database Studio belongs to Kwiva Cloud.
- An AI builder. AI Builder may produce reviewed CMS source patches but CMS does not host prompt-to-app generation.
- A new search engine. Search stays in `@kwivajs/data` Postgres FTS unless a future ADR approves another engine.
- A new storage engine. Media uses `@kwivajs/storage`.
- A WordPress plugin host. Extensions are installed source packages with generated manifests, never uploaded PHP-like plugin archives or arbitrary runtime code.
- A provider control plane. Stripe, PayPal, carriers, tax vendors, SMS vendors, analytics vendors, Neon, Cloudflare, and WAF providers stay behind sealed adapters and Cloud descriptors.

| Concern                                                    | Owner                                                            | Packaging            | Document                      |
| ---------------------------------------------------------- | ---------------------------------------------------------------- | -------------------- | ----------------------------- |
| Generated and curated back-office screens                  | `@kwivajs/panel`                                                 | Separate package     | `docs/features/panel.md`      |
| Visual components and icons                                | `@kwivajs/ui-kit`                                                | Framework package    | `docs/features/ui-kit.md`     |
| Content authoring and delivery                             | `@kwivajs/cms`                                                   | Separate package     | This plan                     |
| WordPress-scale extension families                         | `@kwivajs/cms-*`                                                 | Separate packages    | This plan                     |
| Sealed third-party provider SDKs                           | `@kwivajs/payments-*`, `@kwivajs/shipping-*`, and other adapters | Separate packages    | This plan and framework ADRs  |
| Hosted projects, deployments, databases, domains, security | `@kwivajs/cloud`, `@kwivajs/deploy`                              | Hosted product       | `docs/features/cloud.md`      |
| Prompt-to-app generation                                   | `@kwivajs/ai`                                                    | Cloud-hosted builder | `docs/features/ai-builder.md` |

### 0.1 Reference feature mapping

| EmDash strength                                     | Kwiva CMS response                                                          |
| --------------------------------------------------- | --------------------------------------------------------------------------- |
| Structured Portable Text instead of serialized HTML | Additive `CmsPortableDocument` IR stored as JSON through `@kwivajs/data`    |
| Panel, media library, menus, taxonomies, widgets    | CMS panel built on `@kwivajs/panel` primitives                              |
| Visual schema builder                               | V1 schema is code-first; later schema drafts become reviewed source patches |
| Blog, marketing, and portfolio templates            | Starter collections and theme templates                                     |
| Revisions, drafts, scheduled publishing, FTS, RSS   | V1 or V1.x CMS capabilities                                                 |
| Passkey-first auth and RBAC                         | Reuse Kwiva auth; map CMS roles to abilities                                |
| Sandboxed plugins with capability manifests         | App-local extensions first; sandboxed runner only after ADR                 |
| Agent skills, CLI, MCP context                      | `kwiva cms:*` commands and deterministic manifest context for AI Builder    |
| WordPress migration                                 | Dry-run importer with media queue, mapping, and rollback                    |
| Portable storage and database layers                | Reuse `@kwivajs/data` (including search) and `@kwivajs/storage` seams       |

### 0.2 Deliberate divergence from EmDash

EmDash creates content types in the database through a visual schema builder. Kwiva CMS V1 does not.

Reason: Kwiva’s frozen model IR, REST derivation, CLI generators, generated manifests, and deployment parity all assume schema is source-defined. Runtime schema mutation would create a second source of truth and would make Neon and Cloudflare builds differ from dev.

Therefore:

- V1: `defineCmsCollection` compiles to model references, Panel resources, editor schemas, validation schemas, and render descriptors.
- V1.x: a “schema builder” produces a reviewable source patch using the same artifact discipline as AI Builder.
- Later: direct runtime schema mutation only after an ADR amendment and a versioned content-schema registry exists.

### 0.3 WordPress plugin parity policy

WordPress plugin breadth is a product target. WordPress plugin architecture is not.

Every WordPress-like capability must be placed in one of four buckets:

| Bucket                           | Meaning                                                                                                                | Examples                                                                                                                       | Owner                       |
| -------------------------------- | ---------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ | --------------------------- |
| CMS core                         | Content primitives that every CMS app needs and that must share one manifest, editor, revision, and rendering pipeline | Collections, fields, blocks, drafts, revisions, preview, media, taxonomies, menus, FTS, SEO basics, RSS, sitemap, WXR importer | `@kwivajs/cms`              |
| First-party CMS extension family | WordPress plugin categories implemented as source-defined collections, Panel pages, jobs, events, and adapters         | Commerce, forms, memberships, community, events, booking, LMS, support, marketing, security, backup, multilingual              | `@kwivajs/cms-*`            |
| Provider adapter descriptor      | Capability that requires an external SDK or hosted service; the real engine is sealed in one adapter package           | Stripe, PayPal, carriers, tax vendors, SMS, push, analytics, WAF policies, object-cache backends                               | Owning `@kwivajs/*` adapter |
| Deferred with written reason     | Capability that conflicts with the frozen IR, engine seals, or trust model                                             | Marketplace code execution, sandboxed arbitrary plugins, runtime schema mutation, autonomous LLM content mutation              | ADR required before work    |

This taxonomy prevents a second plugin runtime from forming inside CMS. A “plugin” in Kwiva is a reviewed package dependency plus a generated manifest entry, not an uploaded archive or database row.

## 1. Reading order

Read these documents in order before implementing a wave:

1. `docs/features/panel.md` for in-built generated-screen guarantees and generated artifact names.
2. `docs/features/panel.md` for panel, resource, field, action, and widget primitives.
3. `docs/framework/07-feature-catalog.md` for `defineX` and `make:` rules.
4. `docs/framework/06-package-map.md` for the current package graph.
5. `docs/framework/adr/ADR-0009-definex-surface-covenant.md` for factory and engine-seal rules.
6. `docs/framework/adr/ADR-0013-convention-based-assembly.md` for config and default-folder conventions.
7. `docs/framework/adr/ADR-0020-search-postgres-fts.md` and `ADR-0022-model-ir-search.md` for search constraints.
8. `docs/features/cloud.md` for protected preview deployment integration.
9. `docs/features/ai-builder.md` before CM7 if generated patch integration is in scope.
10. The wave in section 7 that is being implemented.

## 2. Objective

Build a content platform that satisfies eleven promises:

1. **Structured content:** rich text is a versioned document IR, not stored HTML.
2. **Fast authoring:** editors get a polished panel with drafts, revisions, preview, scheduling, and publishing.
3. **No schema drift:** collections are code-first and compile through the same generated artifacts as the rest of the app.
4. **No duplicate infrastructure:** CMS uses Panel, Data, Storage, Search, Jobs, Events, and Mail instead of forking them.
5. **Safe public rendering:** block renderers, URL allowlists, escaping, metadata validation, and strict unknown-block handling.
6. **Safe preview:** short-lived, hashed, revision-scoped tokens layered under Kwiva abilities and optional Cloudflare Access.
7. **Portable delivery:** generated public routes work in local Bun, Neon Functions, and Cloudflare Workers.
8. **Extensible without unsafe plugins:** app-local extensions declare capabilities; sandboxed execution waits for an ADR.
9. **Migration-ready:** WordPress import is dry-run first, idempotent, and rollbackable.
10. **WordPress-scale breadth:** the extension catalog covers the major WordPress plugin categories, with each category mapped to a Kwiva core feature, first-party family package, sealed adapter, or deferred ADR.
11. **Provider isolation:** payment, shipping, tax, SMS, push, analytics, and other third-party SDKs are imported only by owning adapters; CMS and extension bundles consume generated descriptors.

Include as much as possible by designing the full inventory now, tagging every item with a tier and wave, and shipping V1 and V1.x in contiguous waves. Later features stay behind explicit adapters so they do not distort V1.

## 3. Current-state findings

### 3.1 Packages

The active repo has 16 packages:

```text
@kwivajs/core, @kwivajs/data, @kwivajs/http, @kwivajs/auth, @kwivajs/client,
@kwivajs/ui, @kwivajs/jobs, @kwivajs/events, @kwivajs/mail, @kwivajs/cli,
@kwivajs/testing, @kwivajs/storage, @kwivajs/mcp, @kwivajs/workflows,
@kwivajs/jobs-pg-boss, @kwivajs/mail-resend
```

The provider packages are config-selected adapters with internal builders and
installers; none is an app-facing `defineX` factory.

The following packages are proposed or planned and do not exist yet:

```text
@kwivajs/ui-kit
@kwivajs/panel
@kwivajs/panel
@kwivajs/cms
@kwivajs/deploy
@kwivajs/cloud
@kwivajs/ai
@kwivajs/neon
@kwivajs/cloudflare

@kwivajs/cms-extension-kit
@kwivajs/cms-authoring
@kwivajs/cms-forms
@kwivajs/cms-seo
@kwivajs/cms-commerce
@kwivajs/cms-memberships
@kwivajs/cms-community
@kwivajs/cms-events
@kwivajs/cms-bookings
@kwivajs/cms-directory
@kwivajs/cms-lms
@kwivajs/cms-support
@kwivajs/cms-media
@kwivajs/cms-marketing
@kwivajs/cms-analytics
@kwivajs/cms-security
@kwivajs/cms-backup
@kwivajs/cms-operations
@kwivajs/cms-multilingual
@kwivajs/cms-developer

@kwivajs/payments-stripe
@kwivajs/payments-paypal
@kwivajs/shipping-<provider>
@kwivajs/tax-<provider>
@kwivajs/sms-<provider>
@kwivajs/push-<provider>
@kwivajs/analytics-<provider>
```

Panel is opt-in and embedded in product terms. CMS, the CMS extension families, and provider adapters are separately installed packages. `@kwivajs/cms` must not be added as a dependency of core, Panel, Cloud, any CMS extension family, or any provider package. Extension families depend inward on `@kwivajs/cms` and `@kwivajs/cms-extension-kit`; provider adapters depend on their own sealed SDK only and never on CMS.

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

`@kwivajs/storage` already provides:

- Disk registry.
- `put`, `get`, `head`, `exists`, `delete`, `list`, `url`, `signedUrl`, and `signedUploadUrl`.
- Tenant key prefixing.
- `StorageError`.

CMS media must use these APIs. No direct S3, R2, filesystem, or provider SDK call.

`@kwivajs/data` owns Postgres FTS through:

- Additive model `search` block.
- `.search(term, options)`.
- `db.searchable(table, fields, { language? })`.
- `reindexSearch`.

CMS search must generate additive search configuration and call the data-layer search API. No new search engine in V1.

### 3.4 Panel seams to consume

`docs/features/panel.md` defines:

- `definePanel`, `definePanelResource`, `definePanelField`, `definePanelAction`, `definePanelWidget`, `definePanelPage`.
- Panel manifest schema version 1.
- Panel base paths and abilities.
- Resource lowering into Panel screen descriptors.
- Field, table, relation, action, lens, metric, widget, tool, and notification primitives.
- Generated artifacts under `src/.kwiva/`.

CMS registers its authoring UI as a Panel. CMS-specific screens use Panel page and widget factories where possible; CMS owns only content-specific editors and services.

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

- `engine-imports.test.ts` has no CMS editor, sanitizer, importer, provider adapter, or sandbox runner owner yet. Every new engine needs one owner before its wave ships.
- `graph.test.ts` has `KNOWN_UNUSED` with exactly four entries and that list may only shrink. Extension family edges must be added without closing a cycle.
- `barrel-surface.test.ts` snapshots exports per entry point and is additive-only.
- `size-budget.test.ts` uses 400 lines per file and 80 lines per function; the file baseline has zero exceptions.
- `folder-convention.test.ts` has an empty `missingIndex` baseline.

### 3.7 ADR numbering conflict

ADR-0025 is the accepted numbering registry
(`docs/framework/adr/ADR-0025-adr-numbering-registry.md`). CMS owns ADR-0080
through ADR-0097. Do not hard-code ADR numbers in source code.

## 4. Target product

### 4.1 Product shape

Authoring routes:

```text
/panel/cms
/panel/cms/collections/:collection
/panel/cms/collections/:collection/new
/panel/cms/collections/:collection/:id
/panel/cms/collections/:collection/:id/revisions
/panel/cms/collections/:collection/:id/preview
/panel/cms/media
/panel/cms/taxonomies/:taxonomy
/panel/cms/menus/:menu
/panel/cms/imports
/cms → redirect to /panel/cms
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

| Tier  | Meaning                                                   | Examples                                                                                                                                                                                                                                           |
| ----- | --------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| V1    | Required for first release (CM0–CM8)                      | Code-first collections, structured document IR, authoring panel, drafts, revisions, preview, scheduling, publish, media, taxonomies, menus, FTS, SEO, feeds, sitemap, themes, extension foundation, WordPress importer, generated artifact parity. |
| V1.x  | Same architecture, additive extension families (CM9–CM11) | Autosave, multi-locale, inline visual editing, moderation queues, content fulfillment API, media derivatives, schema draft to source patch, authoring, forms, SEO, performance, media, analytics, commerce core, and payment adapters.             |
| V2    | Full WordPress-scale catalog (CM12–CM14)                  | Commerce monetization, memberships, community, events, bookings, directories, LMS, support, marketing, automation, notifications, security, privacy, backup, operations, developer tools, multi-site content hub.                                  |
| Later | Opt-in or dependent on future ADRs                        | Direct runtime schema mutation, extension marketplace, sandboxed plugin runner, visual theme editor, provider-native edge KV cache, vector search.                                                                                                 |

Interpretation of include as much as possible: design the full inventory now, ship V1, V1.x, and V2 in contiguous waves, and leave Later features behind adapters and ADRs so they do not distort V1.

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
@kwivajs/cms → @kwivajs/panel
           → @kwivajs/panel
           → @kwivajs/ui-kit
           → @kwivajs/core
           → @kwivajs/data
           → @kwivajs/http
           → @kwivajs/ui
           → @kwivajs/client
           → @kwivajs/storage
           → @kwivajs/jobs
           → @kwivajs/events
           → @kwivajs/mail

@kwivajs/cms-extension-kit → @kwivajs/cms
                         → @kwivajs/core
                         → @kwivajs/panel
                         → @kwivajs/data
                         → @kwivajs/jobs
                         → @kwivajs/events

@kwivajs/cms-* extension family → @kwivajs/cms-extension-kit
                              → @kwivajs/panel
                              → @kwivajs/data
                              → @kwivajs/storage
                              → @kwivajs/jobs
                              → @kwivajs/events
                              → @kwivajs/mail (where declared)
                              → sealed provider adapter subpaths (where declared)

@kwivajs/cli     → @kwivajs/cms/manifest, @kwivajs/cms/build
               → @kwivajs/cms-extension-kit/manifest
               → @kwivajs/cms-*/manifest (pure descriptor subpaths only)
@kwivajs/testing → @kwivajs/cms/server
               → @kwivajs/cms-extension-kit/testing
provider builds → generated artifacts only
```

Rules:

- `@kwivajs/cms` is not a dependency of core, Panel, Cloud, AI, any extension family, or any provider package.
- `@kwivajs/cms` never imports `@kwivajs/cli`, `@kwivajs/cloud`, `@kwivajs/neon`, or `@kwivajs/cloudflare`.
- `@kwivajs/cms-extension-kit` owns extension contracts only. Domain features live in family packages and never in the kit root.
- Extension families depend inward on the kit and CMS; CMS and the kit never depend on extension families.
- Provider adapters depend on their own sealed SDK. They never depend on CMS, and CMS never imports their SDK.
- `@kwivajs/cli` imports only pure `/manifest` and `/build` subpaths for deterministic generation.
- `@kwivajs/testing` may import `@kwivajs/cms/server` and the extension kit testing seam for boot validation.
- Provider build packages inject generated CMS and extension source with `Bun.build({ files })`.
- Adding opaque CMS unit kinds to core is additive and engine-free.

### 5.2 Public subpaths

| Subpath                | Runtime            | Exports                                                                                                          | Rule                                                                             |
| ---------------------- | ------------------ | ---------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| `@kwivajs/cms`         | Browser and SSR    | Factories, collection helpers, panel registration helpers, authoring components, types                           | Browser-safe. No `node:*`, no `bun`, no DB, no secrets.                          |
| `@kwivajs/cms/content` | Browser and server | Portable document IR, validation, transforms, block registry helpers, URL allowlist helpers                      | Pure and deterministic. No editor engine imports.                                |
| `@kwivajs/cms/editor`  | Browser only       | Editor engine wrapper and editor components                                                                      | Sole owner of the approved rich-text editor engine import.                       |
| `@kwivajs/cms/server`  | Server only        | Publishing service, revision service, preview tokens, importers, media references, audit sink, config validation | May use data, storage, jobs, events, mail, auth. No provider SDK.                |
| `@kwivajs/cms/render`  | Browser and SSR    | Block renderers, metadata helpers, safe link handling, strict renderer                                           | Browser-safe. No editor engine.                                                  |
| `@kwivajs/cms/build`   | Build time         | Deterministic codegen descriptors and asset descriptors                                                          | No runtime engine. Consumed by CLI and provider builds through generated output. |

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
src/.kwiva/cms-extensions.gen.ts
src/.kwiva/cms-extension-routes.gen.ts
src/.kwiva/cms-extension-panel.gen.ts
src/.kwiva/cms-extension-jobs.gen.ts
src/.kwiva/cms-extension-assets.gen.ts
src/.kwiva/entry.cms.tsx
src/.kwiva/entry.cms-editor.tsx
dist/cms.js
dist/cms.css
dist/cms-editor.js
dist/cms-extensions.js
dist/cms-extensions.css
```

Extension package layout:

```text
packages/cms-extension-kit/
├── package.json
├── tsconfig.json
├── README.md
└── src/
    ├── index.ts
    ├── manifest/
    │   ├── index.ts
    │   ├── extension-manifest.ts
    │   ├── capability-manifest.ts
    │   ├── compatibility.ts
    │   └── validate.ts
    ├── runtime/
    │   ├── index.ts
    │   ├── local-runner.ts
    │   ├── activation.ts
    │   └── ability-namespace.ts
    ├── testing/
    │   ├── index.ts
    │   ├── capability-fixtures.ts
    │   └── denial-assertions.ts
    └── build/
        ├── index.ts
        └── extension-artifacts.ts

packages/cms-commerce/
├── package.json
├── tsconfig.json
├── README.md
└── src/
    ├── index.ts
    ├── manifest.ts
    ├── catalog/
    ├── cart/
    ├── checkout/
    ├── orders/
    ├── inventory/
    ├── pricing/
    ├── tax/
    ├── shipping/
    ├── coupons/
    ├── payments/
    ├── subscriptions/
    └── panel/
```

Other extension families follow the same shape with only the domain folders they need. Every folder has an `index.ts`.

### 5.4 Config section

Default file: `src/config/cms.ts`.

```ts
import { defineConfig } from "@kwivajs/core";

export default defineConfig<CmsConfig>({
  enabled: true,
  authoring: {
    basePath: "/panel/cms",
    redirectAlias: "/cms",
    panel: "CmsPanel",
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
  extensions: {
    enabled: true,
    allow: ["cms.authoring", "cms.forms", "cms.seo", "cms.commerce"],
    entries: {
      "cms.commerce": {
        enabled: true,
        version: "0.0.1",
        config: "src/config/cms-commerce.ts",
      },
    },
    marketplace: {
      enabled: false,
      registry: null,
    },
  },
});
```

Each enabled extension may have its own config section, for example `src/config/cms-commerce.ts`:

```ts
import { defineConfig } from "@kwivajs/core";

export default defineConfig<CmsCommerceConfig>({
  currency: "USD",
  taxInclusive: false,
  inventory: { track: true, allowBackorder: false },
  checkout: { requireEmail: true, allowGuestCheckout: true },
  paymentProviders: ["stripe", "paypal"],
});
```

Rules:

- One config section per file, matching ADR-0013. The extension config file key is derived from the extension id.
- `cms.enabled: false` is a true no-op. `cms.extensions.enabled: false` disables all extension families but keeps core CMS active.
- `cms.extensions.allow` is an allowlist. A discovered extension not listed here fails validation instead of activating silently.
- An extension entry with `enabled: false` emits no routes, Panel pages, widgets, jobs, event handlers, assets, or migrations.
- `marketplace.enabled` stays `false` until the marketplace and sandbox ADRs are approved.
- `authoring.panel` must be a generated or explicit Panel const.
- `editor.engine` is pinned in CM0 and sealed in CM3.
- `preview.requireAbility` is checked in addition to any Cloudflare Access protection.
- Provider names in extension config are adapter descriptors, not SDK imports or secrets.
- Missing or invalid config fails boot with an actionable error.

### 5.5 App-facing factories

All factories use convention-based naming. The const name is the identity and must end with the construct suffix. The first argument may be a model or taxonomy reference; that is not a string name argument.

```ts
// src/app/cms/collections/posts-cms-collection.ts
import { defineCmsCollection } from "@kwivajs/cms";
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
import { defineCmsBlock } from "@kwivajs/cms";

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

The extension contract is declared with the same `defineX` discipline:

```ts
// src/app/cms/extensions/commerce-cms-extension.ts
import { defineCmsExtension } from "@kwivajs/cms-extension-kit";

export const CommerceCmsExtension = defineCmsExtension({
  id: "cms.commerce",
  version: "0.0.1",
  requires: {
    cms: ">=0.1.0",
    packages: [
      "@kwivajs/data",
      "@kwivajs/storage",
      "@kwivajs/jobs",
      "@kwivajs/mail",
    ],
  },
  config: "src/config/cms-commerce.ts",
  abilities: {
    namespace: "cms.ext.commerce",
    grants: ["catalog.view", "product.update", "order.refund", "report.view"],
  },
  capabilities: {
    models: ["Product", "Cart", "Order", "Coupon", "Subscription"],
    routes: ["/shop", "/shop/:slug", "/cart", "/checkout", "/account/orders"],
    panel: { panel: "CommercePanel", pages: ["OrdersPage"] },
    jobs: ["ExpireCartsJob", "ReconcileOrdersJob"],
    events: { subscribe: ["order.paid"], publish: ["product.created"] },
    storage: { disk: "public", prefix: "commerce/" },
    mail: { templates: ["OrderReceipt", "AbandonedCart"] },
    search: { collections: ["Product"] },
    outbound: { domains: ["api.stripe.com", "api.paypal.com"] },
    edge: { cachePolicies: ["product-page", "cart-fragment"] },
  },
  // Always denied in V1 and V1.x:
  // rawSql, arbitraryFs, arbitraryNetwork, runtimeSchemaMutation,
  // llm, secretRead, providerManagement, gateEdit, arbitraryRuntimeCode.
});
```

Every factory has a `make:` target:

| Factory                        | Suffix                | Folder                               | Generator                                    |
| ------------------------------ | --------------------- | ------------------------------------ | -------------------------------------------- |
| `defineCmsCollection`          | `Collection`          | `src/app/cms/collections`            | `kwiva make:cms-collection <Name>`           |
| `defineCmsField`               | `Field`               | `src/app/cms/fields`                 | `kwiva make:cms-field <Name>`                |
| `defineCmsBlock`               | `Block`               | `src/app/cms/blocks`                 | `kwiva make:cms-block <Name>`                |
| `defineCmsTaxonomy`            | `Taxonomy`            | `src/app/cms/taxonomies`             | `kwiva make:cms-taxonomy <Name>`             |
| `defineCmsMenu`                | `Menu`                | `src/app/cms/menus`                  | `kwiva make:cms-menu <Name>`                 |
| `defineCmsTheme`               | `Theme`               | `src/app/cms/themes`                 | `kwiva make:cms-theme <Name>`                |
| `defineCmsRenderer`            | `Renderer`            | `src/app/cms/renderers`              | `kwiva make:cms-renderer <Name>`             |
| `defineCmsExtension`           | `Extension`           | `src/app/cms/extensions`             | `kwiva make:cms-extension <Name>`            |
| `defineCmsImporter`            | `Importer`            | `src/app/cms/importers`              | `kwiva make:cms-importer <Name>`             |
| `defineCmsPaymentProvider`     | `PaymentProvider`     | `src/app/cms/commerce/payments`      | `kwiva make:cms-payment-provider <Name>`     |
| `defineCmsShippingProvider`    | `ShippingProvider`    | `src/app/cms/commerce/shipping`      | `kwiva make:cms-shipping-provider <Name>`    |
| `defineCmsTaxProvider`         | `TaxProvider`         | `src/app/cms/commerce/tax`           | `kwiva make:cms-tax-provider <Name>`         |
| `defineCmsFormAction`          | `FormAction`          | `src/app/cms/forms/actions`          | `kwiva make:cms-form-action <Name>`          |
| `defineCmsWebhookTarget`       | `WebhookTarget`       | `src/app/cms/integrations/webhooks`  | `kwiva make:cms-webhook-target <Name>`       |
| `defineCmsNotificationChannel` | `NotificationChannel` | `src/app/cms/notifications/channels` | `kwiva make:cms-notification-channel <Name>` |

The first nine factories are required for CM1. The extension-specific factories are added with their owning waves and must not be introduced as untyped objects or ad-hoc registries.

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

export interface CmsExtensionCapabilityManifest {
  readonly models: readonly string[];
  readonly routes: readonly string[];
  readonly panel: {
    readonly panel?: string;
    readonly pages: readonly string[];
    readonly widgets: readonly string[];
  };
  readonly jobs: readonly string[];
  readonly events: {
    readonly subscribe: readonly string[];
    readonly publish: readonly string[];
  };
  readonly storage: {
    readonly disk?: string;
    readonly prefix?: string;
  };
  readonly mail: {
    readonly templates: readonly string[];
  };
  readonly search: {
    readonly collections: readonly string[];
  };
  readonly outbound: {
    readonly domains: readonly string[];
  };
  readonly edge: {
    readonly cachePolicies: readonly string[];
  };
}

export interface CmsExtensionDescriptor {
  readonly schemaVersion: 1;
  readonly id: string;
  readonly package: string;
  readonly version: string;
  readonly config: string | null;
  readonly requires: {
    readonly cms: string;
    readonly packages: readonly string[];
  };
  readonly abilities: {
    readonly namespace: string;
    readonly grants: readonly string[];
  };
  readonly capabilities: CmsExtensionCapabilityManifest;
  readonly denied: readonly string[];
  readonly enabled: boolean;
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

The extension record types above are owned by `@kwivajs/cms` so the core manifest stays self-contained. `@kwivajs/cms-extension-kit` imports and re-exports them; it does not fork the contract.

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
- Media references point through `@kwivajs/storage`; no arbitrary paths.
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
cmsPaymentProviders
cmsShippingProviders
cmsTaxProviders
cmsFormActions
cmsWebhookTargets
cmsNotificationChannels
```

Extension-specific unit kinds are additive and opaque to core. The CLI lowers enabled extension capabilities into routes, Panel descriptors, job registrations, event subscriptions, and assets using the same manifest pipeline as core CMS units.

Add matching additive arrays and opaque interfaces to `packages/core/src/app/define-app.ts`. No `@kwivajs/cms` import in core.

`packages/testing/src/boot/boot-app-root.ts` does the real wiring:

1. Validate `config.cms`.
2. Load discovered CMS units.
3. Build `cmsManifest` with an explicit option taking precedence over discovery.
4. Register the CMS Panel through `@kwivajs/panel/server`.
5. Create the CMS controller through `@kwivajs/cms/server`.
6. Register generated authoring and public additive pages.
7. Keep `enabled: false` a true no-op.

CLI codegen emits concrete additive pages through `definePage(path, ...)`. Route matching does not depend on a new splat feature.

### 5.9 Security model

1. **Shell guard:** CMS authoring requires `cms.access` and the Panel guard.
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
10. **Media:** uploads use signed URLs through `@kwivajs/storage`. Deletion checks references and soft-deletes by default.
11. **Taxonomy and menus:** mutations are ability-gated and audited. Menu builders reject cycles.
12. **Importers:** dry-run first; writes are idempotent and rollbackable; external HTML is quarantined and sanitized.
13. **Extensions:** capability manifests deny network, filesystem, arbitrary database access, runtime schema mutation, secret reads, provider management, LLM calls, and arbitrary runtime code by default.
14. **Explicit enablement:** `cms.extensions.allow` and each entry’s `enabled` flag must both permit an extension before codegen or boot registers it.
15. **Capability enforcement:** undeclared models, routes, Panel pages, jobs, events, storage prefixes, mail templates, search collections, outbound domains, or edge policies fail codegen; a runtime guard repeats the check at boot.
16. **Ability namespace:** extension grants are always under `cms.ext.<id>.*`. An extension cannot grant `cms.*`, Panel, Cloud, or provider abilities.
17. **Tenant scoping:** tenant and app IDs are server-injected. Extension routes cannot override them through params, query strings, headers, or document fields.
18. **No raw SQL:** extensions reference models through generated descriptors and call `@kwivajs/data` services only.
19. **Outbound allowlist:** network egress is limited to declared domains and is performed by sealed adapters. Extension code never receives arbitrary fetch or socket access.
20. **Webhook safety:** inbound webhooks verify provider signatures, enforce replay windows, use idempotency keys, and redact payloads from logs.
21. **Payment isolation:** card data never enters CMS models, portable documents, media, logs, audit diffs, analytics events, or generated artifacts.
22. **User-generated content:** forms, comments, reviews, profiles, directories, front-end posting, and imports are validated, escaped, and URL-allowlisted before storage and render.
23. **Destructive actions:** refunds, deletes, data erasure, migration apply, restore, and bulk publish changes require explicit abilities and audit rows.
24. **Backup safety:** restore requires dry-run, explicit confirmation, checksum verification, and an audit record.
25. **No provider access:** CMS never calls Neon or Cloudflare management APIs and never reads provider credentials.
26. **Descriptor-only Cloud:** extensions may emit cache, security-header, redirect, and edge descriptors that Cloud applies; extensions never manage Cloud resources.
27. **No secrets in content:** generated editor config, documents, previews, audit rows, extension manifests, and analytics events contain no credentials or connection strings.
28. **Bundle isolation:** disabled extensions contribute no client or server code; provider SDKs are absent from CMS and extension browser bundles.

### 5.10 Data flow

```text
defineCms* units under default folders
defineCmsExtension + enabled @kwivajs/cms-* family descriptors
  → cms.manifest.gen.ts
  → cms-extensions.gen.ts
  → CLI codegen
      ├─ Panel and resource descriptors
      ├─ extension Panel pages and widgets
      ├─ editor schema and validation schemas
      ├─ public route and extension route descriptors
      ├─ FTS and extension search descriptors
      ├─ media and taxonomy descriptors
      ├─ job and event-handler registrations
      ├─ outbound domain and edge policy descriptors
      └─ asset manifests
  → shared boot seam
  → CMS controller + Panel + extension panels + public pages
  → structured document service
      ├─ validate
      ├─ revision
      ├─ preview
      ├─ schedule
      ├─ publish
      └─ render
  → extension runtime
      ├─ verify capability manifest
      ├─ verify ability namespace and tenant scope
      ├─ dispatch approved job or event handler
      └─ call sealed adapter by descriptor
```

CMS uses Panel for authoring composition, extension panels and generated screen primitives, Data for persistence and FTS, Storage for media, Jobs for scheduled and import work, Events for lifecycle hooks, and Mail for notification adapters. Extension families add domain-specific collections, routes, jobs, events, and descriptors; sealed adapters add third-party SDK behavior.

### 5.11 Deployment-target parity

- Dev writes generated modules to `src/.kwiva/`.
- `@kwivajs/neon/build` and `@kwivajs/cloudflare/build` inject the same generated source with `Bun.build({ files })`.
- Public route descriptors are generated, not discovered at runtime.
- Asset URLs come from the CMS asset manifest, never from disk paths.
- Preview tokens work in every target because they are app-level signed records, not provider-native secrets.
- Editor chunks are emitted separately from public chunks.
- Extension chunks are emitted per enabled family and never include disabled families or provider SDKs.
- Edge cache, redirect, security-header, and access descriptors generated by extensions are data only; Cloud decides whether and how to apply them.
- FTS uses `@kwivajs/data` and remains Postgres-first on Neon and over Hyperdrive on Cloudflare.
- A parity test compares dev-emitted CMS and extension manifest text with injected cloud source.
- Cold-start and size budgets include the CMS manifest, enabled extension manifests, and public renderer chunk.

### 5.12 WordPress-scale extension ecosystem

#### 5.12.1 Design rules

1. **Catalog, not plugin runtime.** WordPress feature breadth is modeled as first-party family packages and sealed adapters. There is no plugin upload endpoint, no database-stored executable code, and no PHP-style include model.
2. **One manifest pipeline.** Core CMS units and extension units both lower into deterministic generated files under `src/.kwiva/`. There is no second discovery mechanism.
3. **Capability allowlist.** An extension may use only the models, routes, Panel surfaces, jobs, events, storage prefixes, mail templates, search collections, outbound domains, and edge policies it declares.
4. **Deny by default.** Raw SQL, arbitrary filesystem access, arbitrary network access, runtime schema mutation, secret reads, provider management, gate editing, LLM calls, and arbitrary runtime code are never valid capabilities in V1, V1.x, or CM15 without a new ADR.
5. **Package families over plugin sprawl.** Related WordPress plugin categories are grouped into family packages with subpaths. A thousand plugin categories do not become a thousand runtime dependencies.
6. **Adapters own engines.** Stripe, PayPal, carriers, tax vendors, SMS vendors, push vendors, analytics vendors, SMTP clients, GraphQL engines, and sandbox runners are sealed in adapter packages.
7. **Descriptors cross deployment boundaries.** CMS extensions may emit cache, redirect, security-header, and preview descriptors. Cloud applies them; CMS never manages provider resources.
8. **Disabled means absent.** A disabled extension contributes no generated route, Panel page, widget, job, event handler, asset, migration, or server handler.
9. **Every public construct is a factory.** Domain-specific providers and integrations use `defineCmsPaymentProvider` and sibling factories with `make:` generators, not untyped registration objects.
10. **Source patches only.** AI Builder may generate extension descriptors and app code as reviewed patches. It never installs or executes an extension.

#### 5.12.2 First-party family packages

| Package                      | Owns                                                                                          | Core dependencies                                   | Wave      |
| ---------------------------- | --------------------------------------------------------------------------------------------- | --------------------------------------------------- | --------- |
| `@kwivajs/cms-extension-kit` | Extension contracts, capability manifest, compatibility checks, local runner, testing helpers | `cms`, `core`, `panel`, `data`, `jobs`, `events`    | CM6       |
| `@kwivajs/cms-authoring`     | Custom fields, content types, relationships, editorial calendar, scheduled changes, revisions | `extension-kit`, `panel`, `data`, `jobs`            | CM9       |
| `@kwivajs/cms-forms`         | Forms, surveys, polls, quizzes, conditional fields, uploads, spam protection, entry export    | `extension-kit`, `panel`, `data`, `storage`, `mail` | CM9       |
| `@kwivajs/cms-multilingual`  | Locales, translations, locale routing, region content                                         | `extension-kit`, `data`, `http`                     | CM9       |
| `@kwivajs/cms-seo`           | Metadata, schema, breadcrumbs, redirects, 404 monitor, sitemap index, link checker            | `extension-kit`, `data`, `http`                     | CM10      |
| `@kwivajs/cms-analytics`     | Privacy-first analytics, funnels, content performance, dashboards, event explorer             | `extension-kit`, `data`, `jobs`                     | CM10      |
| `@kwivajs/cms-media`         | Media folders, galleries, image editor, oEmbed, derivatives, watermark, CDN descriptors       | `extension-kit`, `storage`, `jobs`                  | CM10      |
| `@kwivajs/cms-commerce`      | Catalog, cart, checkout, orders, inventory, pricing, tax, shipping, coupons, subscriptions    | `extension-kit`, `data`, `storage`, `jobs`, `mail`  | CM11–CM12 |
| `@kwivajs/cms-memberships`   | Roles, private content, paywalls, user profiles, registration, invites, access rules          | `extension-kit`, `data`, `auth`, `mail`             | CM12      |
| `@kwivajs/cms-community`     | Comments, forums, directories, profiles,following, reputation, badges                         | `extension-kit`, `data`, `events`, `mail`           | CM13      |
| `@kwivajs/cms-events`        | Events, calendars, recurring events, ticketing, waitlists                                     | `extension-kit`, `data`, `jobs`, `mail`             | CM13      |
| `@kwivajs/cms-bookings`      | Appointments, reservations, seating, venue and restaurant bookings                            | `extension-kit`, `data`, `jobs`, `mail`             | CM13      |
| `@kwivajs/cms-directory`     | Directories, classifieds, job boards, listings, maps, paid listings                           | `extension-kit`, `data`, `search`                   | CM13      |
| `@kwivajs/cms-lms`           | Courses, lessons, quizzes, grades, progress, certificates, enrollment, drip content           | `extension-kit`, `data`, `jobs`, `mail`             | CM13      |
| `@kwivajs/cms-support`       | Helpdesk, tickets, live chat adapters, knowledge base, FAQ, status page                       | `extension-kit`, `data`, `events`, `mail`           | CM13      |
| `@kwivajs/cms-marketing`     | Newsletters, popups, opt-ins, landing pages, A/B tests, social feeds, pixels                  | `extension-kit`, `data`, `mail`, `jobs`             | CM14      |
| `@kwivajs/cms-security`      | Audit log, 2FA, captcha, login protection, role manager, security headers, scan adapters      | `extension-kit`, `auth`, `data`, `events`           | CM14      |
| `@kwivajs/cms-backup`        | Backups, restore, migration, clone descriptors, maintenance mode, health checks               | `extension-kit`, `data`, `storage`, `jobs`          | CM14      |
| `@kwivajs/cms-operations`    | Image optimization, lazy load, cleanup, asset hints, cache policies, Core Web Vitals          | `extension-kit`, `storage`, `jobs`, `data`          | CM10–CM14 |
| `@kwivajs/cms-developer`     | REST/MCP context, CLI commands, debug toolbar, query monitor, feature flags, block SDK        | `extension-kit`, `core`, `mcp`, `data`              | CM14      |

Provider adapters stay separate from CMS families:

```text
@kwivajs/payments-stripe       @kwivajs/payments-paypal
@kwivajs/shipping-<provider>   @kwivajs/tax-<provider>
@kwivajs/sms-<provider>        @kwivajs/push-<provider>
@kwivajs/analytics-<provider>  @kwivajs/email-<provider> (where not covered by @kwivajs/mail)
@kwivajs/waf-<provider>        @kwivajs/data-search-<provider> (only after ADR)
```

An adapter may be used by multiple extension families. An extension family may not import the adapter’s underlying SDK.

#### 5.12.3 WordPress-equivalent extension catalog

Every row is in scope as a module or subpath. A row may ship in several waves when it has foundation and expansion phases.

| Family                   | Kwiva extension modules                                                                                                                                                                                                              | WordPress equivalents                                                                 | Wave      |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------- | --------- |
| Authoring                | `custom-fields`, `content-types`, `taxonomy-tools`, `relationships`, `advanced-blocks`, `reusable-blocks`, `duplicate-content`, `content-expirator`, `scheduled-changes`, `editorial-calendar`, `front-end-posting`, `revision-diff` | ACF, CPT UI, Pods, Taxonomy Terms Order, Post Expirator, PublishPress, Duplicate Post | CM9       |
| Forms and surveys        | `forms`, `form-actions`, `surveys`, `polls`, `quizzes`, `file-uploads`, `conditional-fields`, `spam-protection`, `entry-export`                                                                                                      | Contact Form 7, Gravity Forms, WPForms, Formidable, Quiz Maker, polls/surveys         | CM9       |
| SEO and discovery        | `seo`, `schema`, `breadcrumbs`, `redirects`, `404-monitor`, `canonical`, `robots`, `sitemap-index`, `link-checker`, `search-facets`, `synonyms`                                                                                      | Yoast, Rank Math, Redirection, Broken Link Checker, Search & Replace                  | CM10      |
| Performance              | `image-optimization`, `lazy-load`, `cache-policies`, `object-cache-descriptor`, `database-cleanup`, `asset-hints`, `core-web-vitals`, `accessibility-checker`                                                                        | WP Rocket, W3 Total Cache, Smush, ShortPixel, PerfMatters                             | CM10      |
| Commerce core            | `catalog`, `variants`, `cart`, `checkout`, `orders`, `inventory`, `pricing`, `tax`, `shipping`, `coupons`, `gift-cards`, `bundles`                                                                                                   | WooCommerce, Easy Digital Downloads, WP eCommerce                                     | CM11      |
| Commerce monetization    | `subscriptions`, `memberships`, `paywalls`, `digital-downloads`, `donations`, `invoicing`, `affiliates`, `multi-vendor`, `pos`, `wishlist`, `reviews`, `abandoned-cart`, `product-feeds`                                             | Woo Subscriptions, MemberPress, Restrict Content Pro, AffiliateWP, Dokan, GiveWP      | CM12      |
| Payments                 | `payments`, `payment-methods`, `webhooks`, `refunds`, `disputes`, `recurring-billing`, `payment-receipts`                                                                                                                            | Woo payment gateways, Stripe and PayPal plugins                                       | CM11–CM12 |
| Memberships and access   | `roles`, `capabilities`, `private-content`, `paid-content`, `user-profiles`, `login`, `registration`, `invite-codes`, `content-restriction`, `email-verification`                                                                    | MemberPress, Paid Memberships Pro, Ultimate Member, Restrict Content                  | CM12      |
| Community                | `comments`, `forums`, `user-directories`, `profiles`, `following`, `private-messages`, `reputation`, `badges`, `leaderboards`                                                                                                        | bbPress, BuddyPress, Ultimate Member, comment plugins                                 | CM13      |
| Events and bookings      | `events`, `calendar`, `bookings`, `appointments`, `reservations`, `ticketing`, `waitlist`, `recurring-events`, `venue-seating`, `restaurant-reservations`                                                                            | The Events Calendar, Event Tickets, WooCommerce Bookings                              | CM13      |
| Directories and listings | `directory`, `classifieds`, `job-board`, `resume-submissions`, `listings`, `maps`, `search-filters`, `paid-listings`                                                                                                                 | WP Job Manager, GeoDirectory, Classified Listing                                      | CM13      |
| LMS and education        | `courses`, `lessons`, `quizzes`, `grades`, `progress`, `certificates`, `enrollment`, `drip-content`, `course-reviews`                                                                                                                | LearnDash, LifterLMS, Tutor LMS                                                       | CM13      |
| Support                  | `helpdesk`, `tickets`, `live-chat`, `chatbots`, `knowledge-base`, `faq`, `status-page`, `customer-portal`                                                                                                                            | Awesome Support, Tawk.to, knowledge-base and status plugins                           | CM13      |
| Media                    | `media-folders`, `galleries`, `image-editor`, `video`, `audio`, `podcast`, `documents`, `oembed`, `watermark`, `derivatives`, `cdn-descriptor`                                                                                       | Media Library Organizer, NextGEN Gallery, WP Media Folder, podcasting plugins         | CM10      |
| Marketing                | `newsletters`, `email-campaigns`, `transactional-email`, `popups`, `opt-ins`, `landing-pages`, `ab-testing`, `social-sharing`, `social-feeds`, `retargeting-pixels`, `coupon-tracking`                                               | Mailchimp for WP, Popup Maker, SeedProd, MonsterInsights, social plugins              | CM14      |
| Automation/integrations  | `webhooks`, `inbound-webhooks`, `outbound-webhooks`, `zapier-bridge`, `make-bridge`, `crm-sync`, `calendar-sync`, `payment-sync`, `api-keys`, `scim`                                                                                 | Zapier, Make, Uncanny Automator, WP Webhooks, CRM integrations                        | CM14      |
| Notifications            | `push-notifications`, `sms`, `email-digest`, `slack`, `discord`, `in-app-notifications`, `digest-preferences`                                                                                                                        | Push, SMS, Slack, Discord, and digest notification plugins                            | CM14      |
| Analytics                | `privacy-analytics`, `ecommerce-analytics`, `funnels`, `cohorts`, `content-performance`, `conversion-goals`, `dashboards`, `event-explorer`                                                                                          | Google Analytics plugins, MonsterInsights, independent analytics                      | CM10      |
| Security                 | `audit-log`, `activity-log`, `role-manager`, `two-factor`, `captcha`, `spam-protection`, `login-protection`, `firewall-policy-descriptor`, `security-headers`, `malware-scan-adapter`                                                | Wordfence, Sucuri, iThemes Security, WP Activity Log, captcha plugins                 | CM14      |
| Privacy/compliance       | `gdpr`, `cookie-consent`, `data-export`, `data-erasure`, `consent-log`, `retention-policy`, `privacy-dashboard`, `age-gate`                                                                                                          | GDPR Cookie Compliance, WP GDPR Compliance, consent plugins                           | CM14      |
| Backup and operations    | `backups`, `restore`, `migration`, `clone`, `staging-descriptor`, `maintenance-mode`, `coming-soon`, `health-check`, `log-viewer`, `environment-badge`                                                                               | UpdraftPlus, BackupBuddy, Duplicator, WP Staging, maintenance plugins                 | CM14      |
| Developer tools          | `rest-api`, `graphql`, `mcp-context`, `cli-commands`, `debug-toolbar`, `query-monitor`, `feature-flags`, `block-sdk`, `extension-template`, `codegen-recipes`                                                                        | Query Monitor, WP-CLI, GraphQL and REST extensions, debug plugins                     | CM14      |
| Multisite/localization   | `multilingual`, `translation-management`, `locale-routing`, `region-content`, `multi-site`, `network-dashboard`, `white-label`                                                                                                       | WPML, Polylang, Multisite, white-label plugins                                        | CM9/CM14  |

Deferred categories:

| WordPress category                       | Kwiva position                                                         | Reason                                                                               |
| ---------------------------------------- | ---------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| Plugin upload/marketplace code execution | Deferred to CM15 and a dedicated ADR                                   | Supply-chain risk; conflicts with installed-source and generated-manifest model      |
| Arbitrary sandboxed PHP-like plugins     | Replaced by capability-scoped first-party families and sealed adapters | Runtime code execution would break engine seals and deployment parity                |
| Visual runtime schema mutation           | Source-patch workflow only                                             | Frozen model IR and deterministic codegen require source as the source of truth      |
| Autonomous AI content mutation           | AI Builder produces reviewed patches only                              | No LLM or sampling in framework runtime code; approval boundary required             |
| Third-party search engine plugins        | Adapter after ADR                                                      | Postgres FTS is the V1 engine; a second engine needs consistency and migration rules |

#### 5.12.4 Extension lifecycle

1. **Install:** app adds the extension family package and any required provider adapters through the package manager.
2. **Declare:** app creates a `defineCmsExtension` descriptor under `src/app/cms/extensions/` or uses the family’s generated default descriptor.
3. **Allow:** `src/config/cms.ts` lists the extension id in `extensions.allow`.
4. **Enable:** the extension entry sets `enabled: true` and points to its config section.
5. **Compile:** CLI resolves `requires`, validates the capability manifest, and emits extension manifest, route, Panel, job, and asset files.
6. **Boot verify:** `@kwivajs/cms-extension-kit/runtime` rechecks the generated manifest, ability namespace, tenant scope, outbound domains, and provider adapter availability.
7. **Activate:** approved routes, Panel pages, jobs, event handlers, and descriptors become part of the app manifest.
8. **Deactivate:** `enabled: false` removes all contributions from the next generated bundle and boot cycle.
9. **Upgrade:** extension version and `requires.cms` are checked against a compatibility matrix. Breaking upgrades fail validation with migration instructions.
10. **Uninstall:** package removal plus config removal yields no residual generated entry; a dry-run command lists every route, job, and asset that would disappear.

Generated extension artifacts are additive-only and contain no timestamps, absolute paths, secrets, provider credentials, or raw production rows.

#### 5.12.5 Compatibility and versioning

- CMS manifest schema version remains `1`. Extension capability manifest schema version starts at `1` and may only grow additively.
- Every extension declares `version`, `requires.cms`, and `requires.packages` using semver ranges.
- `@kwivajs/cli` writes a deterministic resolved compatibility table into `src/.kwiva/cms-extensions.gen.ts`.
- An extension that declares an unknown model, route kind, ability namespace, provider adapter, or edge policy fails codegen.
- A provider adapter upgrade that changes webhook payload shape requires a descriptor version bump and migration test.
- Extension removal shrinks generated files; no tombstone records remain in generated output.
- Breaking changes to a family package require a changeset and an update note in `docs/features/cms.md`.
- A compatibility matrix test runs against the current `@kwivajs/cms` version, the previous minor, and the next planned minor stub.

#### 5.12.6 Extension engine seals

| Engine or SDK               | Sole owner                             | CMS/extension rule                                     |
| --------------------------- | -------------------------------------- | ------------------------------------------------------ |
| Stripe SDK                  | `@kwivajs/payments-stripe`             | Commerce emits descriptors only                        |
| PayPal SDK                  | `@kwivajs/payments-paypal`             | Commerce emits descriptors only                        |
| Carrier/shipping SDK        | `@kwivajs/shipping-<provider>`         | Shipping descriptors only                              |
| Tax provider SDK            | `@kwivajs/tax-<provider>`              | Tax descriptors only                                   |
| SMS SDK                     | `@kwivajs/sms-<provider>`              | Notification channel descriptors only                  |
| Push SDK                    | `@kwivajs/push-<provider>`             | Notification channel descriptors only                  |
| Analytics SDK               | `@kwivajs/analytics-<provider>`        | Browser-side snippets are allowlisted descriptors only |
| SMTP or mail client SDK     | Existing `@kwivajs/mail` adapters      | Mail templates only                                    |
| GraphQL engine, if approved | Dedicated sealed package               | Never in `@kwivajs/cms` root                           |
| XML/ZIP importer parsers    | `@kwivajs/cms/server` importer subpath | Never in browser or public bundles                     |
| Sandbox runner, if approved | Dedicated adapter after ADR            | Never in V1, V1.x, or CM15 without approval            |

#### 5.12.7 Extension acceptance gates

- An undeclared capability fails codegen and boot verification.
- A disabled extension emits no routes, Panel pages, widgets, jobs, event handlers, assets, migrations, or server handlers.
- Extension grants cannot escape `cms.ext.<id>.*`.
- Tenant IDs cannot be supplied or overridden by extension route params.
- Form, comment, review, profile, directory, and front-end-posting inputs reject scripts and unsafe URLs.
- Payment webhook signature failure is rejected; replayed webhooks are idempotent.
- Card data is absent from CMS models, logs, documents, audit rows, and analytics descriptors.
- Refund, erasure, delete, migration apply, and restore actions are ability-gated and audited.
- Backup restore requires dry-run, checksum verification, and explicit confirmation.
- SEO metadata rejects scripts and unsafe URLs.
- Edge descriptors are identical in dev, Neon, and Cloudflare injected bundles.
- No provider SDK appears in CMS core, extension family, or browser bundles.
- No extension imports `bun`, `node:fs`, raw SQL modules, provider management APIs, or secret stores.
- Provider adapter owners are recorded in `test/functionality/engine-imports.test.ts`.
- Extension package edges are recorded in `test/functionality/graph.test.ts` and remain acyclic.

#### 5.12.8 Marketplace and sandbox boundary

CM15 may add an extension registry only after an ADR covering package signing, compatibility checks, permission review, update channels, revocation, and offline verification. Until then:

- `extensions.marketplace.enabled` remains `false`.
- No extension is installed from a remote registry by CMS code.
- AI Builder may propose package additions and config changes as reviewed patches; a human approves and the package manager installs them.
- Sandboxed Worker or WASM runners are not introduced. First-party family packages and sealed adapters are the only execution model.

## 6. Maximal feature inventory

Every item below is in scope for at least one wave. Bracketed labels show the target tier and wave.

### 6.1 Collections and schema

- [ ] `defineCmsCollection` with model reference, fields, route, taxonomies, and publishing options [V1/CM1]
- [ ] `defineCmsField` for custom field descriptors [V1/CM1]
- [ ] Generated content model mapping [V1/CM1]
- [ ] Generated validation schemas [V1/CM1]
- [ ] Generated editor schemas [V1/CM1]
- [ ] Generated Panel resources for each collection [V1/CM2]
- [ ] Code-defined default and named views [V1/CM2]
- [ ] Runtime schema draft to source patch [V1.x/CM7 seam]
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
- [ ] Editor engine wrapper behind `@kwivajs/cms/editor` [V1/CM3]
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

- [ ] Media library through `@kwivajs/storage` disks [V1/CM4]
- [ ] Signed upload URLs [V1/CM4]
- [ ] Required alt text for images [V1/CM4]
- [ ] Media usage registry and soft delete [V1/CM4]
- [ ] `defineCmsTaxonomy` and term management [V1/CM4]
- [ ] Category and tag routes [V1/CM5]
- [ ] `defineCmsMenu` and menu builder [V1/CM4]
- [ ] Menu cycle detection [V1/CM4]
- [ ] Postgres FTS through `@kwivajs/data` [V1/CM4]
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

### 6.7 Extension foundation and importers

- [ ] `defineCmsExtension` with capability manifest [V1/CM6]
- [ ] `@kwivajs/cms-extension-kit` contracts and runtime [V1/CM6]
- [ ] Trusted app-local extension runner [V1/CM6]
- [ ] Capability denial tests [V1/CM6]
- [ ] Extension enablement and allowlist validation [V1/CM6]
- [ ] Generated extension manifest, routes, Panel, jobs, and assets [V1/CM6]
- [ ] Extension ability namespace and tenant-scope guards [V1/CM6]
- [ ] Engine seal entries for provider adapters [V1/CM6]
- [ ] `defineCmsImporter` [V1/CM6]
- [ ] WordPress WXR importer [V1/CM6]
- [ ] WordPress REST API importer [V1/CM6]
- [ ] Dry-run report [V1/CM6]
- [ ] Media download queue [V1/CM6]
- [ ] Author and taxonomy mapping [V1/CM6]
- [ ] Rollback archive [V1/CM6]
- [ ] Sandboxed Worker runner [Later/CM15]
- [ ] Plugin marketplace [Later/CM15]

### 6.8 Authoring, forms, and localization extensions

- [ ] `@kwivajs/cms-authoring` package [V1.x/CM9]
- [ ] Custom fields and content-type helpers [V1.x/CM9]
- [ ] Taxonomy tools and term ordering [V1.x/CM9]
- [ ] Relationships and reusable blocks [V1.x/CM9]
- [ ] Advanced blocks and block SDK [V1.x/CM9]
- [ ] Duplicate content and content expirator [V1.x/CM9]
- [ ] Scheduled changes and editorial calendar [V1.x/CM9]
- [ ] Front-end posting with moderation [V1.x/CM9]
- [ ] Revision diff and compare [V1.x/CM9]
- [ ] `@kwivajs/cms-forms` package [V1.x/CM9]
- [ ] Forms, surveys, polls, and quizzes [V1.x/CM9]
- [ ] `defineCmsFormAction` and actions registry [V1.x/CM9]
- [ ] Conditional fields and file uploads [V1.x/CM9]
- [ ] Spam protection and entry export [V1.x/CM9]
- [ ] `@kwivajs/cms-multilingual` package [V1.x/CM9]
- [ ] Translation management and locale routing [V1.x/CM9]
- [ ] Region content and white-label foundation [V2/CM14]

### 6.9 SEO, performance, media, and analytics extensions

- [ ] `@kwivajs/cms-seo` package [V1.x/CM10]
- [ ] Metadata, schema, breadcrumbs, and canonical rules [V1.x/CM10]
- [ ] Redirects and 404 monitor [V1.x/CM10]
- [ ] Robots, sitemap index, link checker, search facets, synonyms [V1.x/CM10]
- [ ] `@kwivajs/cms-operations` performance modules [V1.x/CM10]
- [ ] Image optimization and lazy loading [V1.x/CM10]
- [ ] Cache policies and object-cache descriptors [V1.x/CM10]
- [ ] Database cleanup and asset hints [V1.x/CM10]
- [ ] Core Web Vitals and accessibility checks [V1.x/CM10]
- [ ] `@kwivajs/cms-media` package [V1.x/CM10]
- [ ] Media folders, galleries, and image editor [V1.x/CM10]
- [ ] Video, audio, podcast, documents, and oEmbed [V1.x/CM10]
- [ ] Watermark, derivatives, and CDN descriptors [V1.x/CM10]
- [ ] `@kwivajs/cms-analytics` package [V1.x/CM10]
- [ ] Privacy analytics, content performance, and dashboards [V1.x/CM10]
- [ ] Ecommerce analytics, funnels, cohorts, and event explorer [V2/CM12]

### 6.10 Commerce core and payments

- [ ] `@kwivajs/cms-commerce` package [V1.x/CM11]
- [ ] Catalog, products, variants, and bundles [V1.x/CM11]
- [ ] Cart, checkout, orders, and order panel [V1.x/CM11]
- [ ] Inventory, pricing, tax, and shipping [V1.x/CM11]
- [ ] Coupons, gift cards, and wishlist foundation [V1.x/CM11]
- [ ] `defineCmsPaymentProvider` and `make:cms-payment-provider` [V1.x/CM11]
- [ ] `defineCmsShippingProvider` and `make:cms-shipping-provider` [V1.x/CM11]
- [ ] `defineCmsTaxProvider` and `make:cms-tax-provider` [V1.x/CM11]
- [ ] `@kwivajs/payments-stripe` adapter [V1.x/CM11]
- [ ] `@kwivajs/payments-paypal` adapter [V1.x/CM11]
- [ ] Payment intents, methods, webhooks, and receipts [V1.x/CM11]
- [ ] Refunds, disputes, and recurring billing [V2/CM12]
- [ ] Signed webhook verification and replay protection [V1.x/CM11]

### 6.11 Commerce expansion, monetization, and access

- [ ] Subscriptions and recurring orders [V2/CM12]
- [ ] `@kwivajs/cms-memberships` package [V2/CM12]
- [ ] Roles, capabilities, private content, and paywalls [V2/CM12]
- [ ] Digital downloads, donations, and invoicing [V2/CM12]
- [ ] Affiliates, multi-vendor, and POS [V2/CM12]
- [ ] Product reviews and abandoned cart [V2/CM12]
- [ ] Product feeds and marketplace exports [V2/CM12]
- [ ] User profiles, login, registration, and invite codes [V2/CM12]
- [ ] Email verification and content restriction rules [V2/CM12]

### 6.12 Community, events, bookings, LMS, and support

- [ ] `@kwivajs/cms-community` package [V2/CM13]
- [ ] Comments, forums, profiles, following, reputation, badges [V2/CM13]
- [ ] User directories, private messages, and leaderboards [V2/CM13]
- [ ] `@kwivajs/cms-events` package [V2/CM13]
- [ ] Events, calendars, recurring events, ticketing, waitlists [V2/CM13]
- [ ] `@kwivajs/cms-bookings` package [V2/CM13]
- [ ] Appointments, reservations, seating, restaurant bookings [V2/CM13]
- [ ] `@kwivajs/cms-directory` package [V2/CM13]
- [ ] Directories, classifieds, job boards, maps, paid listings [V2/CM13]
- [ ] `@kwivajs/cms-lms` package [V2/CM13]
- [ ] Courses, lessons, quizzes, grades, progress, certificates [V2/CM13]
- [ ] Enrollment, drip content, and course reviews [V2/CM13]
- [ ] `@kwivajs/cms-support` package [V2/CM13]
- [ ] Helpdesk, tickets, knowledge base, FAQ, status page [V2/CM13]
- [ ] Live chat and chatbot adapters [V2/CM13]

### 6.13 Marketing, security, backup, operations, and developer tools

- [ ] `@kwivajs/cms-marketing` package [V2/CM14]
- [ ] Newsletters, email campaigns, popups, opt-ins, landing pages [V2/CM14]
- [ ] A/B testing, social sharing, social feeds, retargeting pixels [V2/CM14]
- [ ] `defineCmsWebhookTarget` and inbound/outbound webhooks [V2/CM14]
- [ ] Zapier, Make, CRM, calendar, and payment sync bridges [V2/CM14]
- [ ] API keys, SCIM, and integration health checks [V2/CM14]
- [ ] `defineCmsNotificationChannel` and push/SMS/slack/discord channels [V2/CM14]
- [ ] `@kwivajs/cms-security` package [V2/CM14]
- [ ] Audit log, activity log, role manager, 2FA, captcha, login protection [V2/CM14]
- [ ] Firewall policy and security-header descriptors [V2/CM14]
- [ ] GDPR, cookie consent, data export, erasure, consent log, retention [V2/CM14]
- [ ] `@kwivajs/cms-backup` package [V2/CM14]
- [ ] Backups, restore, migration, clone descriptors, maintenance mode [V2/CM14]
- [ ] Health checks, log viewer, environment badge [V2/CM14]
- [ ] `@kwivajs/cms-developer` package [V2/CM14]
- [ ] REST/MCP context, CLI commands, debug toolbar, query monitor [V2/CM14]
- [ ] Feature flags, extension template, codegen recipes [V2/CM14]

### 6.14 Tooling, AI, Cloud, and parity

- [ ] `kwiva cms:validate` [V1/CM7]
- [ ] `kwiva cms:preview` [V1/CM7]
- [ ] `kwiva cms:publish` [V1/CM7]
- [ ] `kwiva cms:import` [V1/CM7]
- [ ] `kwiva cms:extensions:validate` [V1/CM7]
- [ ] `kwiva cms:extensions:plan` [V1/CM7]
- [ ] Deterministic CMS and extension context for AI Builder [V1/CM7]
- [ ] AI Builder emits CMS and extension factories as reviewed patches [V1/CM7]
- [ ] Cloud preview integration through protected deployment URLs [V1/CM7]
- [ ] Cloud applies extension edge descriptors without managing providers [V1/CM7]
- [ ] Content fulfillment API for mobile apps [V1.x/CM7]
- [ ] Multi-site content hub [V2/CM14]
- [ ] Extension marketplace and signed registry [Later/CM15]

## 7. Wave plan

Each wave ends with a green local gate, a small changeset, and no provider-management surface. Commit after each listed commit point.

### CM0 — Confirm decisions and spikes

**Files:** no runtime source changes. Update this plan and `docs/framework/adr/` only after decisions are recorded.

**Consumes:** EmDash research, Panel plan, ADR-0009, ADR-0013, ADR-0020, ADR-0022, Cloud and AI Builder plans.

**Produces:** written decisions that unblock CM1.

- [ ] **Step 1: Confirm package placement.** Panel is opt-in and embedded; CMS is a separately installed package built on Panel.
- [ ] **Step 2: Confirm authoring base path.** Use `/panel/cms` with `/cms` as a redirect alias.
- [ ] **Step 3: Confirm code-first schema.** Runtime schema mutation is out of scope for V1.
- [ ] **Step 4: Confirm document IR.** Store structured JSON; never raw HTML.
- [ ] **Step 5: Pin the editor engine and version.** Add the exact package to CM3 engine owners.
- [ ] **Step 6: Pin the sanitizer or validation approach.** Record whether a library is used and where it is sealed.
- [ ] **Step 7: Decide locale scope.** Single locale in V1; multi-locale in V1.x.
- [ ] **Step 8: Decide autosave scope.** Explicit save in V1; autosave in V1.x.
- [ ] **Step 9: Confirm extension model.** App-local trusted runner in V1; sandbox and marketplace only after ADR.
- [ ] **Step 10: Confirm extension taxonomy.** Adopt the four buckets in section 0.3: CMS core, first-party family, sealed adapter, deferred with ADR.
- [ ] **Step 11: Confirm package granularity.** Use family packages with subpaths, not one package per WordPress plugin category.
- [ ] **Step 12: Confirm provider adapter priority.** Choose the first payment, shipping, tax, SMS, push, and analytics adapters needed by CM11–CM14.
- [ ] **Step 13: Confirm package names and subpaths.** Use `@kwivajs/cms@0.0.1` with `.`, `/content`, `/editor`, `/server`, `/render`, and `/build`, plus `@kwivajs/cms-extension-kit`.
- [ ] **Step 14: Use the resolved ADR numbering.** CMS draws from ADR-0080
      through ADR-0097 in the ADR-0025 registry.
- [ ] **Step 15: Commit the decision record.**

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
- Produces: `CmsManifest` schema version 1, nine core factories, nine core generators. Extension-specific factories and generators arrive with their owning waves.

- [ ] **Step 1: Scaffold the package** with all subpaths and domain folders.
- [ ] **Step 2: Implement manifest types and builders** with deterministic sorting and dedupe.
- [ ] **Step 3: Implement `validateCmsManifest`** and export it from `@kwivajs/cms/manifest`.
- [ ] **Step 4: Add opaque core unit kinds** for the nine core CMS construct types. Do not import CMS in core; add extension-specific kinds in their owning waves.
- [ ] **Step 5: Add the nine core factories** with suffix validation and frozen return values.
- [ ] **Step 6: Add the nine core CLI generator targets** using existing generator helpers.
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

- [ ] **Step 1: Implement `validateCmsConfig`** in `@kwivajs/cms/server`.
- [ ] **Step 2: Register the CMS Panel** through `@kwivajs/panel/server`.
- [ ] **Step 3: Implement `createCmsController`** with ability checks.
- [ ] **Step 4: Generate `cms.manifest.gen.ts`, `cms-content.gen.ts`, and panel descriptors.**
- [ ] **Step 5: Extend the boot seam** with `cmsManifest`, validate config, mount controller, and register generated pages.
- [ ] **Step 6: Add document list, create, edit, and detail screens.**
- [ ] **Step 7: Implement status model:** draft, review, scheduled, published, archived.
- [ ] **Step 8: Implement explicit save with optimistic revision checks.**
- [ ] **Step 9: Implement revision creation, list, diff, and restore.**
- [ ] **Step 10: Implement publish and unpublish.**
- [ ] **Step 11: Implement scheduling through `@kwivajs/jobs`** with idempotency keys.
- [ ] **Step 12: Add audit rows** and guarded-field redaction.
- [ ] **Step 13: Write tests** for unauthorized publish, revision races, restore, scheduler idempotence, and audit redaction.
- [ ] **Step 14: Run gates and commit.**

```bash
bun test packages/cms packages/panel packages/jobs packages/testing
bun run ci
git add packages/cms packages/panel packages/cli packages/testing examples .changeset
git commit -m "feat(cms): add authoring revisions and publishing"
```

**DoD:** an editor can draft, revise, schedule, publish, and restore content with audit.

### CM3 — Structured editor and blocks

- [ ] **Step 1: Implement `@kwivajs/cms/content` portable IR types and validators.**
- [ ] **Step 2: Implement `@kwivajs/cms/editor` wrapper** around the pinned editor engine.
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
- [ ] **Step 4: Add media library screens** using `@kwivajs/storage`.
- [ ] **Step 5: Add signed upload URLs and allowed MIME checks.**
- [ ] **Step 6: Enforce required alt text for images.**
- [ ] **Step 7: Add media usage registry and soft delete.**
- [ ] **Step 8: Implement `defineCmsTaxonomy` and term management.**
- [ ] **Step 9: Implement `defineCmsMenu` and menu builder with cycle detection.**
- [ ] **Step 10: Wire FTS through `@kwivajs/data` additive search configuration.**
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

### CM6 — Extension foundation, importers, and V1.x authoring adapters

**Files:**

- Create `packages/cms-extension-kit/` with `manifest`, `runtime`, `testing`, and `build` subpaths.
- Modify `packages/cms/src/extensions/`, CLI codegen, config validation, and core opaque unit seams.
- Modify `test/functionality/engine-imports.test.ts` and `graph.test.ts` baselines for adapter owners and extension edges.

**Interfaces:**

- Consumes: `CmsManifest`, CMS config, Panel registration, generator conventions.
- Produces: `CmsExtensionDescriptor`, `CmsExtensionCapabilityManifest`, trusted local runner, generated extension artifacts.

- [ ] **Step 1: Scaffold `@kwivajs/cms-extension-kit` with all domain folders and `index.ts` files.**
- [ ] **Step 2: Implement `defineCmsExtension` with suffix, id, version, and `requires` validation.**
- [ ] **Step 3: Implement `CmsExtensionCapabilityManifest` normalize and merge helpers.**
- [ ] **Step 4: Implement capability denial for raw SQL, arbitrary FS, arbitrary network, schema mutation, LLM, secret reads, provider management, gate edits, and runtime code.**
- [ ] **Step 5: Implement `extensions.allow`, per-entry enablement, and marketplace-disabled config validation.**
- [ ] **Step 6: Implement the trusted app-local runner with ability-namespace and tenant-scope guards.**
- [ ] **Step 7: Emit `cms-extensions.gen.ts`, `cms-extension-routes.gen.ts`, `cms-extension-panel.gen.ts`, `cms-extension-jobs.gen.ts`, and `cms-extension-assets.gen.ts`.**
- [ ] **Step 8: Add extension compatibility checks for `requires.cms` and package versions.**
- [ ] **Step 9: Add `kwiva cms:extensions:validate` and `kwiva cms:extensions:plan` dry-run commands.**
- [ ] **Step 10: Add capability denial, disabled-extension emission, namespace escape, and tenant override tests.**
- [ ] **Step 11: Implement `defineCmsImporter`.**
- [ ] **Step 12: Add WordPress WXR and REST API importers with dry-run, media queue, mapping, idempotency, and rollback archive.**
- [ ] **Step 13: Add autosave to drafts, review queue, multi-locale foundation, and media derivative seam as V1.x adapters.**
- [ ] **Step 14: Run gates and commit.**

```bash
bun test packages/cms packages/cms-extension-kit packages/cli packages/jobs
bun run typecheck
bun test test/functionality/ --path-ignore-patterns="archive"
bun run ci
git add packages/cms packages/cms-extension-kit packages/cli packages/jobs test/functionality examples .changeset
git commit -m "feat(cms): add extension foundation and importers"
```

**DoD:** an extension cannot exceed declared capabilities, disabled extensions emit nothing, and WordPress export imports safely in dry-run and apply modes.

### CM7 — Tooling, AI Builder, Cloud, and parity

- [ ] **Step 1: Add `kwiva cms:validate`.**
- [ ] **Step 2: Add `kwiva cms:preview`.**
- [ ] **Step 3: Add `kwiva cms:publish`.**
- [ ] **Step 4: Add `kwiva cms:import`.**
- [ ] **Step 5: Wire `kwiva cms:extensions:validate` and `kwiva cms:extensions:plan` into the CLI help and CI recipes.**
- [ ] **Step 6: Expose deterministic CMS and extension context to AI Builder through generated manifests only.**
- [ ] **Step 7: Allow AI Builder to generate CMS factories, extension descriptors, provider config, and templates as reviewed patches.**
- [ ] **Step 8: Do not allow prompt-driven runtime schema mutation, package installation, extension activation, or provider management.**
- [ ] **Step 9: Wire Cloud preview so protected preview URLs can load CMS preview tokens.**
- [ ] **Step 10: Add Cloud application of extension cache, redirect, and security-header descriptors without exposing provider management to extensions.**
- [ ] **Step 11: Add content fulfillment API descriptors as a V1.x seam.**
- [ ] **Step 12: Test patch validation, context redaction, preview integration, and descriptor parity.**
- [ ] **Step 13: Emit identical generated CMS and extension source in dev, Neon, and Cloudflare builds.**
- [ ] **Step 14: Add parity tests comparing dev and injected manifest text.**
- [ ] **Step 15: Run gates and commit.**

```bash
bun test packages/cms packages/cms-extension-kit packages/cli packages/testing
bun run ci
git add packages/cms packages/cms-extension-kit packages/cli packages/testing docs .changeset
git commit -m "feat(cms): add tooling ai cloud seams and parity"
```

**DoD:** AI-generated CMS and extension changes follow the same patch, validation, preview, and approval flow as human changes; Cloud applies descriptors only.

### CM8 — Hardening and core CMS release

- [ ] **Step 1: Accessibility pass on editor, authoring UI, and extension panel shells.**
- [ ] **Step 2: Add performance budgets for editor chunk, extension chunks, and public render.**
- [ ] **Step 3: Verify editor engine is absent from public renderer bundle unless visual editing is explicitly enabled.**
- [ ] **Step 4: Verify no editor engine, sanitizer, parser, provider SDK, secrets, absolute paths, or provider management calls leak into server-critical or browser bundles.**
- [ ] **Step 5: Verify disabled extension families contribute no code or generated entries.**
- [ ] **Step 6: Check generated CMS and extension source determinism across repeated builds.**
- [ ] **Step 7: Update all docs, package map, feature catalog, project structure, ADRs, and changesets.**
- [ ] **Step 8: Run full CI and commit.**

```bash
bun run ci
git add packages/cms packages/cms-extension-kit packages/cli docs .changeset
git commit -m "feat(cms): complete hardening docs and core release"
```

**DoD:** green full gate and a deployed fixture app with working authoring, public rendering, and a capability-checked sample extension.

### CM9 — Authoring, forms, and multilingual extensions

**Files:** create `packages/cms-authoring/`, `packages/cms-forms/`, `packages/cms-multilingual/`; modify CLI generator registry, graph and barrel baselines, fixture app, and docs.

**Interfaces:**

- Consumes: extension kit contracts, Panel resource and page factories, CMS collections, jobs, mail.
- Produces: authoring modules, form descriptors, `defineCmsFormAction`, locale descriptors.

- [ ] **Step 1: Scaffold the three family packages with pure `/manifest` and runtime subpaths.**
- [ ] **Step 2: Implement custom fields, content types, taxonomy tools, relationships, reusable blocks, and advanced blocks in `@kwivajs/cms-authoring`.**
- [ ] **Step 3: Implement duplicate content, content expirator, scheduled changes, editorial calendar, front-end posting, and revision diff.**
- [ ] **Step 4: Add moderation for front-end posting and reject scripts and unsafe URLs in submitted content.**
- [ ] **Step 5: Implement `@kwivajs/cms-forms` with forms, surveys, polls, quizzes, conditional fields, uploads, spam protection, and entry export.**
- [ ] **Step 6: Add `defineCmsFormAction` plus `make:cms-form-action` and at least mail, webhook, and collection actions.**
- [ ] **Step 7: Implement `@kwivajs/cms-multilingual` with translation descriptors, locale routing, and region content.**
- [ ] **Step 8: Add capability tests for declared routes, storage prefixes, mail templates, and outbound domains.**
- [ ] **Step 9: Run gates and commit.**

```bash
bun test packages/cms-authoring packages/cms-forms packages/cms-multilingual packages/cms-extension-kit
bun run ci
git add packages/cms-authoring packages/cms-forms packages/cms-multilingual packages/cli test/functionality examples .changeset
git commit -m "feat(cms): add authoring forms and multilingual extensions"
```

**DoD:** authoring, forms, and locale modules activate only when allowed and declared; submitted content cannot inject scripts.

### CM10 — SEO, performance, media, and analytics extensions

**Files:** create `packages/cms-seo/`, `packages/cms-operations/`, `packages/cms-media/`, `packages/cms-analytics/`; add performance and privacy fixtures.

**Interfaces:**

- Consumes: extension kit, generated public routes, storage, jobs, data, Cloud descriptor seam.
- Produces: SEO descriptors, cache/asset descriptors, media modules, privacy analytics events.

- [ ] **Step 1: Implement `@kwivajs/cms-seo` metadata, schema, breadcrumbs, canonical, robots, redirects, and 404 monitor.**
- [ ] **Step 2: Add sitemap index, link checker, search facets, and synonyms through generated data descriptors.**
- [ ] **Step 3: Reject scripts and unsafe URLs in all metadata and redirect targets.**
- [ ] **Step 4: Implement `@kwivajs/cms-operations` image optimization, lazy load, cleanup, asset hints, cache policies, Core Web Vitals, and accessibility checks.**
- [ ] **Step 5: Keep object-cache and database-cleanup capabilities descriptor-only where an engine is not owned by the family.**
- [ ] **Step 6: Implement `@kwivajs/cms-media` folders, galleries, image editor, video, audio, podcast, documents, oEmbed, watermark, derivatives, and CDN descriptors.**
- [ ] **Step 7: Implement `@kwivajs/cms-analytics` privacy events, content performance, dashboards, funnels, and event explorer without importing vendor SDKs.**
- [ ] **Step 8: Add analytics adapters as sealed packages where a vendor SDK or browser snippet is required.**
- [ ] **Step 9: Verify cache, redirect, and security descriptors are identical in dev, Neon, and Cloudflare injected bundles.**
- [ ] **Step 10: Run gates and commit.**

```bash
bun test packages/cms-seo packages/cms-operations packages/cms-media packages/cms-analytics
bun run ci
git add packages/cms-seo packages/cms-operations packages/cms-media packages/cms-analytics packages/cli examples .changeset
git commit -m "feat(cms): add seo performance media and analytics extensions"
```

**DoD:** discovery and performance extensions improve generated output without owning a new engine or leaking provider SDKs.

### CM11 — Commerce foundation and payments

**Files:** create `packages/cms-commerce/`, `packages/payments-stripe/`, `packages/payments-paypal/`; add commerce config and fixture app.

**Interfaces:**

- Consumes: extension kit, catalog models, storage, jobs, mail, sealed payment adapters.
- Produces: catalog, cart, checkout, order, inventory, tax, shipping, coupon, payment, and webhook descriptors.

- [ ] **Step 1: Scaffold `@kwivajs/cms-commerce` with catalog, cart, checkout, orders, inventory, pricing, tax, shipping, and coupons.**
- [ ] **Step 2: Add product variants, bundles, gift cards, and wishlist foundation.**
- [ ] **Step 3: Add `defineCmsPaymentProvider`, `defineCmsShippingProvider`, and `defineCmsTaxProvider` with `make:` generators.**
- [ ] **Step 4: Create `@kwivajs/payments-stripe` and `@kwivajs/payments-paypal` adapter packages owning their SDKs.**
- [ ] **Step 5: Implement payment intents, payment methods, refunds, disputes, recurring billing foundation, and receipts as adapter descriptors.**
- [ ] **Step 6: Implement signed webhook verification, replay windows, idempotency keys, and payload redaction.**
- [ ] **Step 7: Verify card data never enters CMS models, documents, logs, audit rows, analytics, or generated artifacts.**
- [ ] **Step 8: Add Panel order screens and abilities under `cms.ext.commerce.*`.**
- [ ] **Step 9: Run gates and commit.**

```bash
bun test packages/cms-commerce packages/payments-stripe packages/payments-paypal
bun run typecheck
bun test test/functionality/ --path-ignore-patterns="archive"
bun run ci
git add packages/cms-commerce packages/payments-stripe packages/payments-paypal packages/cli test/functionality examples .changeset
git commit -m "feat(cms): add commerce foundation and payment adapters"
```

**DoD:** a shop catalog and checkout work with sealed payment adapters, signed webhooks, and no card data in CMS-owned surfaces.

### CM12 — Commerce expansion, monetization, and access

**Files:** extend `packages/cms-commerce/`, create `packages/cms-memberships/`, expand analytics and tax/shipping adapters.

**Interfaces:**

- Consumes: commerce foundation, auth, mail, events, analytics descriptors.
- Produces: subscriptions, memberships, paywalls, affiliates, multi-vendor, POS, access rules.

- [ ] **Step 1: Add subscriptions, recurring orders, and dunning descriptors through approved adapters.**
- [ ] **Step 2: Add `@kwivajs/cms-memberships` roles, capabilities, private content, paid content, profiles, login, registration, invite codes, and email verification.**
- [ ] **Step 3: Add digital downloads, donations, invoicing, affiliates, multi-vendor, POS, wishlist, reviews, abandoned cart, and product feeds.**
- [ ] **Step 4: Add paywall and content-restriction evaluation server-side on every protected route.**
- [ ] **Step 5: Ensure paid content is absent from public search, RSS, sitemap, previews, and fulfillment responses until allowed.**
- [ ] **Step 6: Add ecommerce analytics descriptors without vendor SDK imports.**
- [ ] **Step 7: Add refund, erasure, and bulk price-change audit tests.**
- [ ] **Step 8: Run gates and commit.**

```bash
bun test packages/cms-commerce packages/cms-memberships packages/cms-analytics
bun run ci
git add packages/cms-commerce packages/cms-memberships packages/cms-analytics examples .changeset
git commit -m "feat(cms): add commerce monetization and membership extensions"
```

**DoD:** paid and restricted content is enforced server-side across routes, search, feeds, previews, and fulfillment.

### CM13 — Community, events, bookings, directories, LMS, and support

**Files:** create `packages/cms-community/`, `cms-events/`, `cms-bookings/`, `cms-directory/`, `cms-lms/`, `cms-support/`.

**Interfaces:**

- Consumes: extension kit, models, auth, jobs, mail, events, storage.
- Produces: community and education domain modules with sanitized user-generated content.

- [ ] **Step 1: Implement `@kwivajs/cms-community` comments, forums, directories, profiles, following, private messages, reputation, badges, and leaderboards.**
- [ ] **Step 2: Sanitize and validate all community-submitted content and reject unsafe URLs.**
- [ ] **Step 3: Implement `@kwivajs/cms-events` events, calendars, recurring events, ticketing, and waitlists.**
- [ ] **Step 4: Implement `@kwivajs/cms-bookings` appointments, reservations, seating, venue, and restaurant booking modules.**
- [ ] **Step 5: Implement `@kwivajs/cms-directory` directories, classifieds, job boards, maps, search filters, and paid listings.**
- [ ] **Step 6: Implement `@kwivajs/cms-lms` courses, lessons, quizzes, grades, progress, certificates, enrollment, drip content, and reviews.**
- [ ] **Step 7: Implement `@kwivajs/cms-support` helpdesk, tickets, knowledge base, FAQ, status page, and chat adapters.**
- [ ] **Step 8: Add tenant, ability, spam, and moderation tests for all user-generated modules.**
- [ ] **Step 9: Run gates and commit.**

```bash
bun test packages/cms-community packages/cms-events packages/cms-bookings packages/cms-directory packages/cms-lms packages/cms-support
bun run ci
git add packages/cms-community packages/cms-events packages/cms-bookings packages/cms-directory packages/cms-lms packages/cms-support examples .changeset
git commit -m "feat(cms): add community events bookings directory lms and support extensions"
```

**DoD:** community and education modules are sanitized, moderated, tenant-scoped, and ability-gated.

### CM14 — Marketing, security, privacy, backup, operations, and developer tools

**Files:** create `packages/cms-marketing/`, `cms-security/`, `cms-backup/`, `cms-developer/`; extend `cms-operations/` and `cms-multilingual/`.

**Interfaces:**

- Consumes: extension kit, mail, jobs, storage, auth, events, data, MCP.
- Produces: marketing, protection, recovery, localization, and developer extension modules.

- [ ] **Step 1: Implement `@kwivajs/cms-marketing` newsletters, campaigns, popups, opt-ins, landing pages, A/B tests, social, and pixels as allowlisted descriptors.**
- [ ] **Step 2: Add `defineCmsWebhookTarget`, `defineCmsNotificationChannel`, inbound/outbound webhooks, bridges, API keys, and SCIM descriptors.**
- [ ] **Step 3: Implement `@kwivajs/cms-security` audit log, activity log, role manager, 2FA, captcha, login protection, headers, and scan adapters.**
- [ ] **Step 4: Implement GDPR, cookie consent, data export, erasure, consent log, retention policy, privacy dashboard, and age gate.**
- [ ] **Step 5: Implement `@kwivajs/cms-backup` backups, restore, migration, clone descriptors, maintenance mode, health checks, and log viewer.**
- [ ] **Step 6: Require dry-run, checksum verification, confirmation, and audit for every restore and migration apply.**
- [ ] **Step 7: Finish `@kwivajs/cms-operations` cleanup, hints, cache policies, Core Web Vitals, accessibility checks, and environment badge.**
- [ ] **Step 8: Implement `@kwivajs/cms-developer` REST/MCP context, CLI commands, debug toolbar, query monitor, feature flags, block SDK, extension template, and codegen recipes.**
- [ ] **Step 9: Finish `@kwivajs/cms-multilingual` multi-site, network dashboard, and white-label modules.**
- [ ] **Step 10: Run gates and commit.**

```bash
bun test packages/cms-marketing packages/cms-security packages/cms-backup packages/cms-developer packages/cms-operations packages/cms-multilingual
bun run ci
git add packages/cms-marketing packages/cms-security packages/cms-backup packages/cms-developer packages/cms-operations packages/cms-multilingual examples .changeset
git commit -m "feat(cms): add marketing security backup and developer extensions"
```

**DoD:** operational and protection modules are audited, reversible where destructive, and descriptor-only where an external engine is involved.

### CM15 — Ecosystem, registry, and sandbox decision gate

CM15 is not authorized by the current plan. It starts only after a dedicated ADR approves package signing, compatibility verification, permission review, update channels, revocation, offline verification, and either a Worker/WASM sandbox or a continued installed-source-only model.

- [ ] **Step 1: Write and approve the extension marketplace ADR.**
- [ ] **Step 2: Write and approve the sandbox runner ADR or record the decision to remain installed-source-only.**
- [ ] **Step 3: Define signed package format and compatibility matrix.**
- [ ] **Step 4: Implement registry discovery as a CLI command, not CMS runtime code.**
- [ ] **Step 5: Implement human approval, package install, and rollback of registry changes.**
- [ ] **Step 6: Add revocation, update channel, and audit workflows.**
- [ ] **Step 7: If approved, implement a dedicated sandbox adapter and re-run all capability escape tests.**
- [ ] **Step 8: Run gates and commit only after both ADRs are accepted.**

**DoD:** no marketplace or arbitrary plugin execution exists until the ADRs are accepted; if accepted, supply-chain and escape gates are green.

## 8. Verification matrix

```bash
bun test packages/cms packages/cms-extension-kit
bun test packages/cms-authoring packages/cms-forms packages/cms-multilingual
bun test packages/cms-seo packages/cms-operations packages/cms-media packages/cms-analytics
bun test packages/cms-commerce packages/cms-memberships
bun test packages/payments-stripe packages/payments-paypal
bun test packages/cms-community packages/cms-events packages/cms-bookings packages/cms-directory packages/cms-lms packages/cms-support
bun test packages/cms-marketing packages/cms-security packages/cms-backup packages/cms-developer
bun test packages/panel packages/panel packages/cli packages/testing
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
- [ ] WordPress importer dry-run reports before writing.
- [ ] WordPress importer apply is idempotent and rollbackable.
- [ ] Dev-generated CMS artifacts match provider-injected artifacts.
- [ ] Editor engine appears only in the editor chunk.
- [ ] No provider credentials appear in generated artifacts or audit rows.

Extension checks:

- [ ] `defineCmsExtension` with an undeclared capability fails codegen.
- [ ] A disabled extension emits no routes, Panel pages, widgets, jobs, event handlers, assets, or migrations.
- [ ] An extension grant outside `cms.ext.<id>.*` is rejected.
- [ ] An extension cannot override tenant or app IDs through route params, query strings, headers, or document fields.
- [ ] Form, comment, review, profile, directory, and front-end-posting inputs reject scripts and unsafe URLs.
- [ ] Payment webhook signature failure is rejected and replayed webhooks are idempotent.
- [ ] Refund is audited and cannot execute twice.
- [ ] Card data is absent from models, documents, logs, audit rows, analytics events, and bundles.
- [ ] Paywalled content is absent from public routes, search, RSS, sitemap, previews, and fulfillment responses until allowed.
- [ ] Backup restore requires dry-run, checksum verification, and explicit confirmation.
- [ ] SEO metadata and redirect targets reject scripts and unsafe URLs.
- [ ] Cache, redirect, and security descriptors are identical in dev, Neon, and Cloudflare injected bundles.
- [ ] No provider SDK appears in CMS core, extension family, or browser bundles.
- [ ] No extension imports `bun`, `node:fs`, raw SQL modules, provider management APIs, or secret stores.
- [ ] Engine-import baselines list every provider adapter owner.
- [ ] Package graph baselines include extension family edges and remain acyclic.

## 9. Documentation and release updates

- [ ] `docs/framework/06-package-map.md`: add `@kwivajs/cms`, `@kwivajs/cms-extension-kit`, all extension family packages, provider adapters, subpaths, ownership, engine seals, and dependency edges.
- [ ] `docs/framework/07-feature-catalog.md`: add all CMS and extension factories with suffixes, folders, and generators.
- [ ] `docs/framework/project-structure.md`: add `src/app/cms/*`, extension-specific app folders, and `src/config/cms*.ts` sections.
- [ ] `docs/features/panel.md`: keep Panel as the opt-in engine underneath CMS and extension panels.
- [ ] `docs/features/panel.md`: state that CMS extension families register Panel pages, resources, widgets, and actions through Panel primitives.
- [ ] `docs/features/cloud.md`: state that Cloud deploys apps containing CMS, applies descriptor-only extension policy, and never hosts CMS authoring or manages provider resources for extensions.
- [ ] `docs/features/ai-builder.md`: add CMS extension factories and descriptor files to the allowed patch catalog; keep runtime schema mutation, package installation, activation, and provider management forbidden.
- [ ] `packages/cms/README.md`: package overview and quick start.
- [ ] `packages/cms-extension-kit/README.md`: extension contract, capability manifest, lifecycle, and denial rules.
- [ ] Changesets for `core`, `cli`, `testing`, `panel`, new `cms`, `cms-extension-kit`, and shipped extension family packages.

## 10. ADRs to add

Allocate these from ADR-0080 through ADR-0097 in the ADR-0025 registry. The
numbers below are planning labels only.

Core CMS:

- `ADR — Kwiva CMS product boundary`
- `ADR — Structured content document IR`
- `ADR — Code-first CMS collections and schema patch path`
- `ADR — CMS revision preview and publishing model`
- `ADR — CMS editor and sanitizer engines`
- `ADR — CMS media taxonomy and menu descriptors`
- `ADR — CMS public rendering and generated routes`

Extension ecosystem:

- `ADR — CMS extension capability model`
- `ADR — CMS extension package families and dependency direction`
- `ADR — CMS extension lifecycle versioning and compatibility`
- `ADR — CMS ability namespace and tenant-scope rules`
- `ADR — CMS commerce domain and payment-data isolation`
- `ADR — CMS provider adapter engine seals`
- `ADR — CMS webhook signature replay and idempotency rules`
- `ADR — CMS backup restore safety`
- `ADR — CMS privacy analytics and consent descriptors`
- `ADR — CMS extension marketplace supply-chain model`
- `ADR — CMS sandboxed runner or installed-source-only decision`

## 11. Risks and mitigations

| Risk                                            | Mitigation                                                                    |
| ----------------------------------------------- | ----------------------------------------------------------------------------- |
| Runtime schema builder undermines frozen IR     | Code-first V1; source-patch workflow later                                    |
| Rich text becomes stored HTML                   | Portable document IR and validation                                           |
| XSS through blocks or links                     | Sanitizer, protocol allowlist, strict renderer                                |
| Preview leaks unpublished data                  | Signed, hashed, short-lived, revision-scoped tokens                           |
| Publishing races                                | Optimistic revision numbers and idempotent jobs                               |
| Editor bundle bloats public pages               | Separate editor entry and asset manifest                                      |
| Media orphaning or accidental deletion          | Usage registry and soft delete                                                |
| Importer corrupts content                       | Dry-run, idempotency, rollback archive                                        |
| Plugin escape                                   | Capability manifests, trusted local runner, later sandbox ADR                 |
| Deployment drift                                | Deterministic generated artifacts and parity tests                            |
| Multi-locale scope grows too early              | Single locale V1; adapters for V1.x                                           |
| Schema builder pressure from AI Builder         | AI emits patches; no runtime schema mutation                                  |
| Extension sprawl creates a huge package graph   | Family packages with subpaths; catalog maps categories to modules             |
| Extension bypasses declared capabilities        | Codegen validation plus boot verification and denial tests                    |
| Provider SDK leaks into CMS bundles             | Engine seals and adapter-only ownership with bundle assertions                |
| Card data enters CMS-owned surfaces             | Payment isolation, redaction tests, and no raw card fields in models          |
| Webhook replay or signature forgery             | Signature verification, replay windows, and idempotency keys                  |
| Paid content leaks into public surfaces         | Server-side paywall checks across routes, search, RSS, sitemap, previews      |
| Restore destroys valid data                     | Dry-run, checksum verification, confirmation, and audit                       |
| Extension ability namespace grants global power | `cms.ext.<id>.*` only; gate rejects `cms.*`, Panel, Cloud, provider abilities |
| Extension upgrade breaks an app                 | Semver compatibility matrix and breaking-change changesets                    |
| Marketplace supply-chain compromise             | Marketplace deferred; signed packages and review model required before CM15   |
| Disabled extension still contributes code       | Generated artifacts derive from enabled allowlist; bundle checks enforce it   |
| Analytics extension becomes a tracker           | Privacy-first descriptors, consent checks, and sealed vendor adapters         |

## 12. Open decisions

Core CMS decisions:

- [ ] Exact rich-text editor engine and package version.
- [ ] Whether Portable Text-compatible libraries are adopted or Kwiva defines its own IR.
- [ ] Exact sanitizer package or custom validator.
- [ ] Single-locale V1 versus basic multi-locale V1.
- [ ] Whether autosave is V1 or V1.x.
- [ ] Whether embeds are allowed in V1 and which providers are allowlisted.
- [ ] Whether schema builder ever mutates runtime schema or only emits source patches.
- [ ] Final `/panel/cms` versus `/cms` primary authoring route.
- [ ] Final ADR numbers after global allocation.

Extension ecosystem decisions:

- [ ] Final family package list, package names, and subpath boundaries.
- [ ] Whether any catalog row should be promoted into `@kwivajs/cms` core before CM9.
- [ ] Initial provider adapters for payments, shipping, tax, SMS, push, and analytics.
- [ ] Whether GraphQL is approved and which package owns the engine.
- [ ] Exact extension config section naming convention.
- [ ] Extension semver compatibility policy and supported CMS version window.
- [ ] Which extension modules ship in V1.x versus V2.
- [ ] Whether marketplace support is ever approved or the catalog stays installed-source-only.
- [ ] Whether a Worker/WASM sandbox is approved, and which adapter owns it if so.
- [ ] Backup storage target and retention defaults.
- [ ] First-party analytics event schema and consent model.

## 13. Final definition of done

CMS is complete when all of the following are true:

1. `@kwivajs/cms` is a separately installed package with `.`, `/content`, `/editor`, `/server`, `/render`, and `/build` subpaths.
2. Panel is opt-in and embedded; CMS, extension families, and provider adapters are separate packages.
3. Every public CMS and extension construct has a `defineX` factory and a `kwiva make:*` generator.
4. The CMS and extension manifests are deterministic, validated, and additive-only.
5. Collections are code-first and do not change the model IR core shape.
6. Structured documents are stored as versioned JSON and never as raw HTML.
7. Draft, preview, scheduling, publishing, and revision flows are covered by ability, tenancy, audit, and redaction tests.
8. Public rendering is strict, escaped, allowlisted, and covered by route and renderer tests.
9. Media, taxonomies, menus, FTS, feeds, and sitemap work through existing Kwiva packages.
10. Extensions enforce capability manifests; disabled extensions emit nothing; importers are dry-run first and rollbackable.
11. The WordPress-equivalent catalog is fully mapped to CMS core, a first-party family package, a sealed adapter, or a deferred ADR.
12. Commerce, payments, memberships, community, events, LMS, marketing, security, privacy, backup, and developer extension waves have shipped or have an explicit deferred decision.
13. Provider SDKs are absent from CMS and extension browser bundles, and all adapter owners are recorded in the engine-import gate.
14. Cloud applies extension descriptors without exposing provider management to extensions.
15. No marketplace, sandbox, runtime schema mutation, or autonomous LLM content mutation exists without an approved ADR.
16. Dev, Neon, and Cloudflare builds inject identical generated CMS and extension artifacts.
17. Documentation, package map, feature catalog, project structure, ADRs, and changesets are updated.
18. `bun run ci` is green.

## 14. Verification register

```bash
bun run ci
bun test test/functionality/ --path-ignore-patterns="archive"
```

Recorded here after implementation:

- [ ] Typecheck exit status: pending.
- [ ] Package tests exit status: pending.
- [ ] Extension family tests exit status: pending.
- [ ] Provider adapter tests exit status: pending.
- [ ] Build exit status: pending.
- [ ] Functionality suite exit status: pending.
- [ ] Full CI exit status: pending.
- [ ] Deployed fixture result: pending.
- [ ] Extension denial suite result: pending.
- [ ] Dev/Neon/Cloudflare extension descriptor parity result: pending.
