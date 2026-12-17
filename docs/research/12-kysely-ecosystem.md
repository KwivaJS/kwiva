# Research — Kysely Ecosystem (awesome-kysely survey)

**Source**: https://github.com/kysely-org/awesome-kysely (curated list, kysely-org, fetched 2026-10-02)
**Relevance**: **Reference** — ecosystem survey run against Kwiva's data-layer scope (ADR-0010, `10-database.md`, `M2-data.md`). Informs ADR-0010's deferred items and scheduled ADRs; Kwiva never imports these packages directly (engine seal: only `@kwivajs/data` may touch `kysely`).

## Ecosystem Shape

84 entries across 11 sections: 20 dialects, 10 adapters, 6 addons, 6 plugins, 4 ORMs, 4 templates, 7 videos, 19 articles, 3 type generators, 3 tools, 2 CLIs.

The list lags the ecosystem it curates: Kysely's first-party `PGliteDialect` and the `kysely-bun-sql` dialect (both central to ADR-0010) have no entries. Treat the list as a map of the long tail, not of Kysely core.

Shape of what exists:

- **Dialects (20)** — serverless/edge Postgres (Neon, PlanetScale, Xata, D1, libSQL, Vercel), exotic backends (S3 Select, DuckDB, SurrealDB), worker-thread SQLite. Almost all irrelevant to Kwiva's Postgres-only, two-driver map (`pglite` dev, Bun.SQL prod).
- **ORMs (4)** — `kysely-orm`, `kysely-mapper`, `kysera`, `kysely-relations`: the exact layer `@kwivajs/data` occupies (ORM duties over a sealed Kysely).
- **Type generators (3)** — DB→TS direction (`kysely-codegen`, `kanel-kysely`, `prisma-kysely`).
- **Migrations/CLIs (2)** — `kysely-migrate`, `kysely-migration-cli`.
- **Addons/plugins (12)** — pagination, caching, access control, naming prefixes, SQL comments, soft-delete timestamps.

## Closed Areas (ecosystem confirms what Kwiva owns)

| Ecosystem                                                                 | Kwiva surface (already specified)                                                                                                                      |
| ------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| ORMs: `kysera`, `kysely-orm`, `kysely-mapper`, `kysely-relations`         | `defineModel` + internal `createRepository` (`M2-data.md:93–105`) — no public `defineRepository` (`M2-data.md:242`)                                    |
| `kysely-migrate`, `kysely-migration-cli`, `kysely-tables`, Atlas articles | `kwiva make:migration \| migrate:generate \| migrate \| migrate:status \| migrate:down` compiled to Kysely's schema builder (`10-database.md:508–557`) |
| `kysely-basic-plugins` (updated_at/deleted_at)                            | `{timestamps, softDelete}` model options (`10-database.md:103–258`)                                                                                    |
| `kysely-plugin-prefix` (table/index prefixes)                             | Framework naming rules — snake_case tables, `{rel}_id` FKs, `{table}_{cols}_{kind}` indexes (`plans/kysely-pglite-bunsql.md:345–354`)                  |
| `pg-mem` (in-memory Postgres)                                             | PGLite in-memory per test file — real Postgres, better parity (`10-database.md:596–607`)                                                               |
| `kysely-shaper` (composable queries)                                      | Fluent query builder incl. subquery-where, logical grouping, `.with()` eager loading (`10-database.md:260–506`)                                        |

Implementation references worth reading during M2 Batch 2.2: `kysera` and `kysely-mapper` (hydration/table↔object mapping), `kysely-relations` (Drizzle-like relations API — comparable to the join planner at `ADR-0010:50–51`).

## Gaps (ecosystem offers, spec silent or deferred)

### G1 — Data-layer pagination

`kysely-paginate` (page/limit helpers), `kysely-cursor` (multi-dialect cursor pagination). Kwiva specifies pagination only at the HTTP/client layers — `{items, total, page}` envelope (`11-server.md:616–632`), `useList`/`useInfiniteList` (`09-client.md:227,257–264`). The model query builder has `limit`/`offset` and a `cursor` _iterator_ (`10-database.md:315–320,376–395`) but no `paginate()`/`cursorPaginate()` method. The envelope's `total` forces every caller to hand-roll a `count(*)`.

### G2 — Raw SQL escape hatch

`kysely-params` (parameterize compiled queries). `10-database.md:60–61` states raw query access "stays behind `@kwivajs/data` helpers" — helper names, signatures, and typing are undefined. Gap is definitional, not architectural.

### G3 — DB→TS type generation

`kysely-codegen` (from live DB), `kanel-kysely` (from Postgres), `prisma-kysely` (from Prisma schema). Kwiva inverts the direction: model IR → migrations/OpenAPI/types (`11-server.md:859–867`). But `db:show` is called the "drift **and stub-generation source**" (`10-database.md:92`) with no elaborated second use. Decide: IR-only, or an independent codegen cross-check in the test lane.

### G4 — Query observability / SQL tagging

`kysely-sqlcommenter` (SQLCommenter-compliant request/route/trace metadata injected into generated SQL), `kysely-hash`, `kysely-plugin-serialize`. Kwiva logs through evlog (ADR-0004) but specifies no query-level tagging (tenant id, request id, route) and no slow-query instrumentation. Relevant when the Telescope-like observability defaults land (Laravel research, `11-laravel.md:58`).

### G5 — Data-layer caching

`kysely-cache` (cache layer over Kysely). Kwiva has route/response cache + tags (`11-server.md:375–382`), tenant-prefixed keys, TanStack Query client cache — but no query-result cache and no invalidation bus; `LISTEN`/`NOTIFY` is explicitly deferred (`plans/kysely-pglite-bunsql.md:517`). Known-deferred, not a hole — but nothing in the spec records it as such.

### G6 — SQL-level access control

`kysely-access-control` (allow/deny/omit or WHERE-injection per table/column), `kysely-grants` (Postgres-style grants on top). Kwiva has tenancy injection in the compiler (`10-database.md:609–667`), a model `permission` field, and Laravel-shaped `definePolicy`/`defineGate` (`11-laravel.md:49`) — but whether/where column- or table-level denial is _enforced at the SQL layer_ is unspecified.

### G7 — Auth storage & adapters

`@auth/kysely-adapter` (official Auth.js adapter). Kwiva's auth engine ADR is "scheduled with the auth phase" (`04-stack-decision.md:21`, `06-package-map.md:41–42`) with only a Better Auth research note (`09-better-auth.md`) on file and a "pluggable" session store (`M5-auth.md:37`). Concrete input for the M5 ADR alongside Better Auth.

## Recommendations (spec-change proposals — not yet decided)

Each is a candidate delta for a separate decision; nothing here has been actioned.

| #   | Proposal                                                                                                                                                                                                                                | Target                                                           | Milestone |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------- | --------- |
| R1  | Add `paginate()` / `cursorPaginate()` to the model query builder, returning the `{items, total, page}` envelope (offset + cursor variants, `kysely-paginate`/`kysely-cursor` semantics)                                                 | `10-database.md` query-builder §                                 | M2        |
| R2  | Define the raw-SQL helper signatures (`sql` template + typed `execute`/`pluck`, always parameterized — `kysely-params` shape), still sealed in `@kwivajs/data`                                                                          | `10-database.md` §raw access (:60–61)                            | M2        |
| R3  | Decide `db:show` stub-generation: stay IR-only, or add an optional `kysely-codegen` cross-check as a test-lane assertion (drift verified independently of Kysely's introspector)                                                        | spike alongside plan R4 (`.stream()`)                            | M2 spike  |
| R4  | Record data-layer query caching + `LISTEN`/`NOTIFY` invalidation as known-deferred in one place (alongside plan §10's deferred list)                                                                                                    | `plans/kysely-pglite-bunsql.md` §10 or `ADR-0010` deferred list  | doc-only  |
| R5  | Feed `@auth/kysely-adapter` (Auth.js) and `kysely-access-control` into the scheduled auth ADR and the policy/permission design — decide auth store schema and whether column/table denial is enforced in the compiler alongside tenancy | auth ADR (scheduled), `05-responsibility-matrix.md` policies row | M5        |
| R6  | Adopt the SQLCommenter pattern (trace/request/tenant metadata in generated SQL) as a requirement for the future observability defaults                                                                                                  | observability defaults (post-M2)                                 | post-M2   |

## Already-Rejected Confirmations

- `kysely-bun-sql` — reference implementation only, not a dependency (peer range excludes 0.29.x) (`ADR-0010:36–38`; plan §3).
- `@bunit/qb` — evaluated, rejected (`plans/kysely-pglite-bunsql.md:77–88,195`).
- Framework adapters (`nestjs-kysely`, `fastify-kysely`, `feathers-kysely`, `@auth/kysely-adapter` as a _package_) — wrong layer; Kwiva owns HTTP/auth wiring (`ADR-0011`, M5).
- Templates, playground, ChatGPT/prompt tools — DX niceties, no data-layer impact.
- All non-Postgres dialects — `sqlite`/`mysql` left the driver map; reversible only by ADR amendment (`ADR-0010:63–65`).
