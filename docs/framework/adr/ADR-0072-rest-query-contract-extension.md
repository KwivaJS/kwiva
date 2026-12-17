---
title: ADR-0072 — REST query contract extension
status: Accepted
date: 2026-12-14
scope: @kwivajs/data, @kwivajs/http, @kwivajs/cli, @kwivajs/panel
---

# ADR-0072 — REST query contract extension

## Context

The framework docs already promise `GET /api/posts` "with filters, pagination"
(`10-database.md`, `11-server.md`), but the current REST spec only reads
pagination. Panel is the first consumer that needs the promise kept, so this is a
`@kwivajs/data` prerequisite, not a Panel private API. Duplicating a query grammar
inside Panel would create a second contract that `/api` clients cannot use.

## Decision

D1 — `@kwivajs/data` adds two pure exports, `parseRestQuery(query, options):
RestQueryPlan` and `applyRestQuery(builder, plan)`, plus `RestQueryOptions` with
`fields`, `relations`, `searchable?`, `softDelete?`, `maxPerPage` (default 100),
`maxInValues` (default 100) and `maxSortKeys` (default 3).

D2 — `restRoutes` applies both functions. The extension ships as a global
additive export with a compatibility note (open decision D2 resolved this way).

D3 — Parameter grammar: `filter.<field>=value` equality with repeated values OR;
`[gte]`, `[lte]`, `[gt]`, `[lt]` ranges; `[in]=a,b` capped by `maxInValues`;
`[null]=true`; `filter.<relation>.<field>` through one declared relation;
`sort=-createdAt,title` capped and only declared fields; `q` uses Postgres FTS
when the model is searchable, otherwise ILIKE over string fields;
`withTrashed`/`onlyTrashed` for soft-delete models; `include` declared relations
only, capped; `fields` declared visible fields only; `page`/`perPage` clamped
1–100; `meta=1` returns `{ data, meta }`.

D4 — The array response stays the default for backward compatibility. `meta` is
`{ page, perPage, total, lastPage, from, to, limited? }`.

D5 — Unknown fields, relations, operators and sort keys are rejected with
`BAD_REQUEST`, never silently ignored.

D6 — The parser is pure and engine-free. It never injects tenant scope; the REST
access layer already requires a tenant and applies `tenant()`.

D7 — Aggregates use the metric RPC endpoint, not the list endpoint. Trash
restore/purge are RPC actions, because the auto-REST surface exposes only
`remove`.

D8 — Input and output schemas are derived from the model IR as structural
Standard Schema values, with no validator engine import in `@kwivajs/data`. That
makes auto-REST routes introspectable, so `route-tree.gen.ts` includes them with
real types.

D9 — `collectRoutes` in `@kwivajs/cli` includes auto-REST specs (when model routes
are enabled) and every boot-mounted controller, so `client.Post.list({ query })`,
`client.PanelController.action(...)` and `kwiva route:list` match runtime.

## Consequences

Positive:

- One query grammar serves Panel, the typed client and `/api` consumers.
- The array response is preserved, so existing clients keep working.
- Typed route-tree entries remove hand-written query-cast code.

Trade-offs:

- The public surface of `@kwivajs/data` grows and must stay additive.
- Every filter is a parsed data shape; there is no raw SQL escape hatch.
- Repeated-key OR semantics can surprise callers expecting AND.
- `meta` is opt-in, so clients handle two response shapes.

## Alternatives considered

- **A Panel-private query parser.** Rejected: it duplicates the REST contract and
  leaves the documented promise unkept.
- **Always returning an envelope `{ data, meta }`.** Rejected: it breaks every
  existing client.
- **A GraphQL surface.** Rejected: the framework is REST-first and the model IR
  already describes the fields.
- **A raw SQL filter parameter.** Rejected: injection surface and engine leakage.

## References

- [panel.md §7.1 REST query contract](../../features/panel.md#71-rest-query-contract),
  [§13 Waves P0.2](../../features/panel.md#13-waves)
- [ADR-0010](ADR-0010-kysely-pglite-bunsql.md) (query builder),
  [ADR-0020](ADR-0020-search-postgres-fts.md) (Postgres FTS),
  [ADR-0014](ADR-0014-file-based-routes.md) (route tree)
- Gates: `graph.test.ts`, `barrel-surface.test.ts`, `engine-imports.test.ts`
- Verification: V-06, V-12, V-24
