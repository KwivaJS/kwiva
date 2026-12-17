# Kwiva framework docset

This directory is the specification of the Kwiva framework. It is the contract
that application code builds against and the reference that the implementation
plan satisfies. Every change to the framework begins here: a new construct is a
`defineX` factory (ADR-0009), a new engine wrapper is a new ADR, and a behavior
change is documented before it is built.

## Reading order

| Path                          | What it answers                                          |
| ----------------------------- | -------------------------------------------------------- |
| `01-executive-summary.md`     | What Kwiva is, in five minutes                           |
| `02-naming-and-brand.md`      | Names, vocabulary, glossary                              |
| `03-architecture-overview.md` | Layers, request flow, package topology                   |
| `04-stack-decision.md`        | Engines and where each sits                              |
| `05-responsibility-matrix.md` | Who owns what, engine by engine                          |
| `06-package-map.md`           | Every `@kwivajs/*` package and its surface               |
| `07-feature-catalog.md`       | Every app-facing construct, with signatures              |
| `08-use-cases.md`             | Who builds what with Kwiva                               |
| `09-client.md`                | Typed client and data hooks                              |
| `10-database.md`              | Database, models, migrations, seeding                    |
| `11-server.md`                | Request lifecycle, routing, middleware, auth, API design |
| `12-ui.md`                    | Pages, layouts, rendering                                |
| `13-workflows.md`             | Durable, resumable workflows                             |
| `14-notifications.md`         | Notifications: channels, delivery context, fakes         |
| `15-i18n.md`                  | Locales, catalogs, pluralization, request scope          |
| `api-reference.md`            | Generated factory table and export index                 |
| `migration-guide.md`          | 0.x → 1.0 upgrade checklist and breaking changes         |
| `dependency-injection.md`     | Boot singletons, overrides, and per-request resolvers    |
| `deployment.md`               | Bun-first topology, env, health endpoint and shutdown    |
| `cli-reference.md`            | `kwiva` CLI, `defineCommand`, signatures, I/O, catalog   |
| `project-structure.md`        | The Laravel-shaped application layout                    |
| `adr/`                        | Accepted through ADR-0141; see ADR-0025 for allocations  |

Canonical auth reference: [`../auth.md`](../auth.md) (Better Auth engine,
config, plugins, authorization bridge and migration notes).

The M11 data-platform ADRs are `ADR-0018` (files-sdk storage, sealed in
`@kwivajs/storage`), `ADR-0019` (Keyv-backed cache/KV in `@kwivajs/core`),
`ADR-0020` (Postgres FTS), `ADR-0021` (MCP v2, sealed in `@kwivajs/mcp`), and
`ADR-0022` (additive `search` block in the model IR). `ADR-0025` is the single
numbering registry: Cloudflare owns ADR-0026–0038, Vercel 0039–0049, Cloud
0050–0065, Panel 0066–0079 (the former Studio and Admin blocks, merged by
amendment), CMS 0080–0097, AI builder 0098–0107, modules 0108–0109, Bun host
0110–0119, UI kit 0120–0131, the v1 decisions ADR-0132–ADR-0139, and durable
workflows ADR-0140 and Better Auth as the sole auth engine ADR-0141. A number
is accepted only when its ADR file exists.

## The docset in one paragraph

Kwiva is a batteries-included TypeScript application framework that runs on
Bun. Application code imports only `@kwivajs/*`. Every app-facing construct is a
`defineX` factory: apps are assembled with `defineApp` (which discovers units
from their default folders), routes and middleware
with `defineController` and `defineMiddleware`, business logic with
`defineService`, persistence with `defineModel`/`defineMigration`/`defineSeeder`,
and pages with `definePage` — while configuration, layouts, and the typed
client live as plain sections and folders (`src/config/`, `src/ui/layouts/`,
the `client` singleton; ADR-0013).
The framework's seal (ADR-0009) keeps engines private inside their wrapper
packages: Elysia handles HTTP and routes (ADR-0011), Eden and TanStack Query
back the typed client (ADR-0012), Kysely
compiles the SQL (PGLite in dev, Bun.SQL against Postgres in production),
evlog provides the logger. The data-platform wave adds files-sdk behind
`@kwivajs/storage`'s disk API, Keyv behind `@kwivajs/core`'s cache/KV facades,
Postgres full-text search declared on models, and MCP v2 tools behind
`@kwivajs/mcp`.

## Release planning

The v1 contract is described by the readiness artifacts under
`../engineering/v1-readiness/`: the version decision and breaking-change list
([20](../../engineering/v1-readiness/20-breaking-api-recommendations.md)), the
published deferred/rejected scope
([21](../../engineering/v1-readiness/21-deferred-features.md)), the readiness
scorecard ([22](../../engineering/v1-readiness/22-v1-readiness-scorecard.md)),
and the benchmark plan and recorded results
([23](../../engineering/v1-readiness/23-performance-benchmark-plan.md), root
`bench/` harness via `bun run bench`).

## Related docs

- `../research/` — archived engine research rationale from the predecessor
  workspace, kept for reference.
- `../engineering-coding-standard.md` — engineering conventions every ADR and
  package change is reviewed against.
