---
title: ADR-0020 — Postgres FTS search: engine, model search option, searchable migration
status: Accepted
date: 2026-11-06
scope: @kwivajs/search, @kwivajs/data, @kwivajs/core
---

# ADR-0020 — Postgres FTS search: engine, model search option, searchable migration

## Context

Model IR already carries `IndexDefinition` and drift introspection, and both
supported drivers are Postgres only (ADR-0010): PGLite (dev/test) and Bun.SQL
(production). The query builder supports `whereLike('%term%')` only — no
stemming, ranking, phrase handling, or partial-lingual tokenization.

Replacing Kysely's public surface with a separate engine would violate the
"one SQL compiler" rule. The right shape: Postgres _is_ the search engine,
used inside `@kwivajs/data` (the only package importing Kysely), with a thin
`@kwivajs/search` package for config, validation, reindex CLI and federated
dispatch.

## Decision

### D1 — Postgres FTS is the v1 engine (both drivers)

- `tsvector` column + GIN index per searchable model (name: `search_vector`).
- `to_tsvector('english', …)` with a supported language literal;
  language is fixed per model at index-creation time.
- Queries use `websearch_to_tsquery()` — natural-language semantics
  (`"quoted phrases"`, `-negation`) are free for app developers.
- `ts_rank()` / `ts_headline()` exposed via typed options, not strings.

### D2 — Search is declared on the model, not per query

Additive `search` block on the model options (IR, `ADR-0022` amendment):

```ts
const Post = defineModel((f) => ({ … }), {
  search: {
    fields: [{ field: "title", weight: "A" }, { field: "body", weight: "B" }],
    language: "english", // default
  },
});
```

- The migration DSL gains `db.searchable(table, fields, options)`, emitting a
  **stored** generated column + GIN index (`ALTER TABLE … ADD COLUMN
search_vector tsvector GENERATED ALWAYS AS (...) STORED; CREATE INDEX …
USING GIN (search_vector);`).
- `migrate:generate` emits `db.searchable(...)` when the model IR declares it.
- No hidden SQL function: a stored generated column is self-healing (row
  updates propagate) and survives `pg_dump`.

### D3 — `Post.search()` is the typed entry point

- `Post.search("graphql")` → bound builder scoped to search mode, with
  automatic `WHERE search_vector @@ websearch_to_tsquery(language, term)`.
- Options: `{ orderBy?: "rank" | "createdAt" | …, limit?: number,
includeRank?: boolean, includeSnippet?: boolean }`.
  `rank` orders by `ts_rank()` desc; explicit `.orderBy(...)` wins.
  `includeRank` adds `searchRank`; `includeSnippet` adds `headline`.
- `.get()` / `.first()` / `count()` work; `.paginate()` unchanged.
- Soft-delete and tenant scopes apply exactly as in normal queries.
- Missing `search` declaration → developer-facing `KwivaError`:
  `SEARCH_NOT_CONFIGURED: model "Post" declares no search fields`.

### D4 — Where the code lives

| Concern                                               | Package           | Notes                               |
| ----------------------------------------------------- | ----------------- | ----------------------------------- |
| `SearchConfig`, validation, federated helper, reindex | `@kwivajs/search` | no Kysely                           |
| `ModelDefinition.options.search`, types               | `@kwivajs/core`   | additive IR only                    |
| `search()` builder + `websearch_to_tsquery` SQL       | `@kwivajs/data`   | `sql` template; Kysely stays sealed |
| CLI `search:reindex`                                  | `@kwivajs/cli`    | calls `@kwivajs/search`             |

`@kwivajs/search` may **not** import Kysely — it uses `@kwivajs/data`'s exported
`withDb((db) => …)` helper (or implements via `reindex('model')` API exported
by `@kwivajs/data`). The engine seal is unchanged.

### D5 — Snippet + rank hydration

`searchRank`, `headline` are snake_case SQL aliases hydrated as `searchRank`
and `headline` (`"headline"` keeps `searchRank` word case-folding in sync —
aliases are emitted quoted).

### D6 — What v1 does not do

Typesense/Meilisearch/Algolia/Meilisearch adapters, vectors/embeddings,
facets, autocomplete, dynamic per-query language, and cross-table ranking
math. Any of these require a separate `SearchEngine` ADR.

## Rationale

- Generated stored columns are atomic with writes; zero triggers to
  regress; back-compat with PG dumps; no write amplification.
- Per-model declaration keeps IR the sole source of search truth — OpenAPI,
  REST and MCP surfaces all see the same search readiness.

## Consequences

- `docs/engineering-coding-standard.md` ownership table unchanged:
  `@kwivajs/core` owns IR types, `@kwivajs/data` owns the SQL.
- Two new commands surface in `kwiva doctor`: model has search config vs
  missing `search_vector` (drift report, non-fatal).
- Search indexes are additive; no existing tables change.

**Related**: ADR-0010, ADR-0022, `docs/framework/10-database.md`,
`ADR-0021` (MCP tools over search).
