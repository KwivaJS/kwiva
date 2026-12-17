# Plan — Convention-based assembly + config-only configuration

**Status:** executed (2026-10-01).
**Supersedes/amends:** ADR-0006 (superseded), ADR-0009 + ADR-0012 (amended) —
recorded in ADR-0013.
**Scope:** docset only (framework prose, phases, ADRs, plans). No engine
research required; this is an app-facing surface revision.

## Decisions

| #   | Decision                           | Detail                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| --- | ---------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| D1  | **Config-only configuration**      | `defineDatabase`, `defineAuth`, `defineClient` are removed as factories. Configuration is plain typed sections in `src/config/*.ts` — **one file per section, each calling `defineConfig()`**: `app.ts`, `database.ts`, `auth.ts`, `logger.ts`, `client.ts`, … File name = section key. `@kwivajs/config` discovers, merges (env overrides), and validates. Root `kwiva.config.ts` is gone.                                                                                                                                                                                                                                            |
| D2  | **Client singleton**               | Framework builds one client from the `client` config section. App code: `import { client, useList, … } from '@kwivajs/client'`. Direct calls keep per-call option overrides; WS hooks lose their `client` argument (`rpc` is injected). One client per app — alternate-client construction is not supported (tests use config/env).                                                                                                                                                                                                                                                                                                    |
| D3  | **Layouts = folder convention**    | `defineLayout` removed. Layouts are plain React components in `src/ui/layouts/`. `root.tsx` wraps every page; path-mirrored names (`admin/users.tsx`) scope their subtree; nearest (deepest) match wraps first and ancestors compose outward. Pages never name a layout: `definePage(path, { load, render })`.                                                                                                                                                                                                                                                                                                                         |
| D4  | **defineApp discovery**            | `defineApp({ name })` scans default folders: `src/app/{models,services,policies,jobs,events,tasks,commands}`, `src/app/http/{controllers,middleware}`, `src/ui/pages`. Explicit arrays (`models?:`, `controllers?:`, …) remain as **additive** registrations (package-shipped units). `providers` is gone: providers are derived from config sections (`database` present → data provider; `auth` present → sessions provider). **Commands** are auto-discovered from `src/app/commands/` (the `commands: [...]` config array is gone too). `@kwivajs/config` loads `src/config/*.ts` itself — `defineApp` takes no `config` argument. |
| D5  | **Field refs: snake_case strings** | Query builder also accepts raw column strings typed by Kysely's schema: `Post.where('published_at', '>', weekAgo)`. Callbacks (`f => f.publishedAt`) remain the camelCase path and stay primary in existing examples. Strings are stored column names, passed untranslated; callbacks are field refs, translated camelCase → snake_case.                                                                                                                                                                                                                                                                                               |

## File-by-file change set

### New files

1. `docs/framework/adr/ADR-0013-convention-based-assembly.md` — D1–D5,
   supersedes ADR-0006, amends ADR-0009 (factory list) + ADR-0012 (owns
   `defineClient` → owns `client` singleton), generator consequences
   (`make:client`/`make:layout` dropped).
2. This plan.

### ADR amendments

3. `ADR-0006-defineclient-factory.md` — `status: Superseded by ADR-0013` +
   blockquote.
4. `ADR-0012-client-stack.md` — amended note; body: config-built singleton.
5. `ADR-0009-definex-surface-covenant.md` — factory list drops
   `defineClient`; note pointing at ADR-0013.

### Framework prose

6. `01-executive-summary.md` — core loop step 1 (discovery, no providers
   list), step 5 (client singleton), what-ships bullets (Client/UI/Toolchain),
   principles 2–3 (ADR-0013).
7. `02-naming-and-brand.md` — `page / layout` row, `client` row.
8. `03-architecture-overview.md` — factories box (drop `defineLayout`,
   `defineClient`; rebalance to 62 chars/line), config + bootstrapping
   paragraphs.
9. `05-responsibility-matrix.md` — public-factory rows (auth, client, ui),
   `kwiva.config.ts` mentions.
10. `06-package-map.md` — package surfaces (data, auth, client, ui, config
    discovery) + `kwiva.config.ts` mentions.
11. `07-feature-catalog.md` — defineApp (discovery + additive arrays, no
    providers), defineModel (string field refs), `definePage and defineLayout`
    → definePage + layouts convention, `defineClient` → configuration note,
    defineCommand (folder discovery), appendix, definition of done step 3.
12. `08-use-cases.md:16` — `defineClient gives…` → `client` singleton.
13. `09-client.md` — rewrite: `client` config section, singleton, package-level
    hook imports, WS hooks without `client` arg, `defineAuth` mention → `auth`
    config, `kwiva.config.ts` mentions.
14. `10-database.md` — config via `src/config/database.ts` plain object;
    field-reference sections gain the snake_case string form + comparison.
15. `11-server.md` — `defineAuth` → `auth` config; `kwiva.config.ts` mentions.
16. `12-ui.md` — `### defineLayout` → layouts folder + resolution rule;
    definePage drops `layout:`; rendering composition; anchor
    `#definelayout` retired (update referencers).
17. `project-structure.md` — scaffold tree (`src/config/`,
    `src/app/commands/`, layouts comment), bootstrap discovery example,
    config-by-folder section, directory rules.
18. `framework/README.md` — summary sentence.
19. `AGENTS.md` — conventions bullet (discovery; config sections, not
    factories).

### Phases

20. `00-master-plan.md` — M4/M5 rows, construct recount (`17 constructs`).
21. `M1-core.md` — Batch 1.1 `AppDefinition` `{ name }` + additive
    arrays, no `providers`; defineConfig gains multi-file discovery/merge of
    `src/config/*.ts`.
22. `M2-data.md` — checked: zero `defineDatabase`/`kwiva.config` occurrences
    (its only reference is the `10-database#database-setup` doc link) — no
    change needed.
23. `M4-ui.md` — 4.2 definePage opts + layout resolution batch (no
    `define-layout.ts`), 4.3 `define-client.ts` → `client.ts` singleton from
    config, 4.4 hook imports, gate/DONE export lines, `#definelayout` ref.
24. `M5-auth.md` — Batch 5.1 `defineAuth` → auth config section + session
    mechanics; exports/gate; commit message.
25. `M8-release-candidate.md` — `kwiva.config.ts` mentions → `src/config/`.

### Plans

26. `elysia-stack-revision.md` — M4 batch titles (`defineClient`) updated to
    the new surface, with an amendment pointer to this plan.

### Historical, amended or untouched

- `docs/research/**` — verbatim provenance, untouched.
- `docs/plans/kysely-pglite-bunsql.md` — point-in-time record of the D7 swap;
  gains only an amendment blockquote (ADR-0013: `defineDatabase` → `database`
  config section).
- `ADR-0005-vite-toolchain.md` — `kwiva.config.ts` mention gets a minimal
  edit only if it refers to the app config file (verified during execution).

## Verification gates

| Gate                                                     | Expectation                                                                                                                               |
| -------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| `defineDatabase\|defineAuth\|defineLayout\|defineClient` | Only ADR-0006 (superseded body), ADR-0012 (amended body), ADR-0013, plans, research — **zero** in framework prose/phases/catalog appendix |
| `kwiva.config`                                           | Only ADR-0005 (toolchain context, if retained), plans, research, M8 scaffold-legacy note (updated) — prose refers to `src/config/*.ts`    |
| `layout:` on definePage / `#definelayout` anchors        | zero                                                                                                                                      |
| `providers:` (app providers)                             | zero in prose/phases (`auth.providers` auth-providers list is a different key — kept)                                                     |
| Field refs                                               | `f => f.` examples retained **and** snake_case string examples present in `10-database` + catalog                                         |
| defineApp                                                | discovery documented in `project-structure`, M1, catalog, 03; bootstrap examples have no per-construct imports                            |
| Commands                                                 | `commands: [...]` registration array zero; `src/app/commands/` discovery documented                                                       |
| Counts                                                   | 00-master-plan construct count = new catalog appendix                                                                                     |
| Diagram                                                  | `03-architecture-overview` box lines ≤ 62 chars after factory-list edit                                                                   |
| Cross-refs                                               | ADR-0013 ↔ ADR-0006/0009/0012 ↔ 07 ↔ 09 ↔ 12 ↔ M1/M4/M5 ↔ plans coherent; every edited file re-read                                       |

## Risks

| #   | Risk                                                | Mitigation                                                                                                                                                                       |
| --- | --------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| R1  | Multi-file config merge order is new design (D1)    | Merge rule recorded in ADR-0013 + `project-structure`: file name keys the section, later files never override earlier ones — env > `src/config/<section>.ts` > built-in defaults |
| R2  | ADR-0012 amended the day it was written             | Single amendment blockquote; ADR-0013 carries the decision record                                                                                                                |
| R3  | Discovery vs explicit arrays ambiguity (dedupe)     | Documented: arrays are additive; a unit discovered twice (folder + array) is registered once, identity = const name                                                              |
| R4  | No alternate client in tests                        | Recorded consequence of D2; per-call options + env-driven config remain                                                                                                          |
| R5  | snake_case strings vs camelCase callbacks confusion | One comparison table in `10-database`; both forms shown side by side                                                                                                             |
| R6  | Layout scope rule (root + path-mirror) unfamiliar   | Rule stated verbatim in ADR-0013 + `12-ui`; worked examples for root/admin/nested                                                                                                |

## Implementation order

1. Plan doc (this file) + ADR-0013.
2. ADR amendments (0006, 0012, 0009).
3. `project-structure.md` (tree first — everything references it).
4. Catalog `07`, then `09-client`, `10-database`, `12-ui`.
5. Remaining prose (`01`, `02`, `03`, `05`, `06`, `08`, `11`, README, AGENTS).
6. Phases (`00`, `M1`, `M2`, `M4`, `M5`, `M8`).
7. Elysia plan amendment.
8. Gate sweep; fix findings; re-read every edited file.

## Checklist

- [x] Plan doc written
- [x] ADR-0013 written
- [x] ADR-0006/0012/0009 amended
- [x] `project-structure.md` rewritten
- [x] `07-feature-catalog.md` updated
- [x] `09-client.md` rewritten
- [x] `10-database.md` updated
- [x] `12-ui.md` updated
- [x] `01`, `02`, `03`, `05`, `06`, `08`, `11`, README, AGENTS updated
- [x] Phases updated (`00`, `M1`, `M2`, `M4`, `M5`, `M8`)
- [x] Elysia plan amended
- [x] All gates green
