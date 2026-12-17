# 12 — Advanced data access

**Status:** Verified presence/absence from source. Prioritization is
interpretation.

## Capability matrix (current)

| Capability           | Status                                                                          | Where                                            |
| -------------------- | ------------------------------------------------------------------------------- | ------------------------------------------------ |
| Raw SQL (public)     | **Absent** from `@kwiva/data` barrel; internal `sql` tag only                   | `dialect/kysely.ts:137`, package `index.ts`      |
| Raw identifiers      | Present (`join`, `SubQuery.from`, string refs, `select(column)`)                | `query/clauses/join.ts`, `query/subquery.ts`     |
| Query scopes         | Model scopes + `scope(name)`, scope statics                                     | `builder.ts:76-97`, `concerns/statics.ts:96-104` |
| Global scopes        | Present, opt out with `withoutGlobalScopes`                                     | `query/globals.ts`                               |
| Soft-delete scopes   | Present (`withTrashed`, `onlyTrashed`)                                          | `grammars/pg.ts:212-217`                         |
| Tenant scopes        | Present (`tenant(id)` + tenant field)                                           | `grammars/pg.ts:218-220`                         |
| Pagination (ORM)     | **Absent** (`limit`/`offset` only); REST has `page/perPage/meta`                | `rest/routes.ts:248-270`                         |
| Cursor pagination    | Paged `cursor()` (PK paging), not a DB cursor                                   | `actions/iterate.ts:77-94`                       |
| Chunking             | `chunk` (offset), `chunkById` (PK)                                              | `actions/iterate.ts:25-61`                       |
| Bulk insert          | `insert(rows)`                                                                  | `actions/read.ts:199-232`                        |
| Bulk update/delete   | `update`, `delete`, `forceDelete`, `restore`                                    | `actions/write.ts`                               |
| Upsert               | `db.upsert` (read-then-write), no builder `upsert`/`onConflict`                 | `runtime/db.ts:22-48`                            |
| Returning            | Used internally; not exposed on the builder                                     | `actions/write.ts`                               |
| Aggregates           | `count`, `max`, `sum`, `avg`, `pluck`, `value`; no `min` terminal               | `actions/aggregates.ts`                          |
| Subqueries           | `where(field, op, q => SubQuery)`, `has`/`whereHas`/`withCount`/`withAggregate` | `query/subquery.ts`, `relations/plans.ts`        |
| CTEs                 | Present (`withCte`, optional recursive)                                         | `query/clauses/advanced.ts`                      |
| Window functions     | Present (`selectWindow`: ranking + aggregates with partition/order)             | `query/grammars/pg.ts`                           |
| JSON queries         | Present (`whereJson` path extraction, `whereJsonContains` containment)          | `query/grammars/pg.ts`                           |
| Grouping             | Present (`groupBy`, `having`)                                                   | `query/clauses/advanced.ts`                      |
| Compound selects     | Present (`union`, `unionAll`)                                                   | `query/clauses/advanced.ts`                      |
| Full-text search     | Present (`search()` + `searchable` migration + `searchAcross`)                  | `clauses/search.ts`, `migrations/searchable.ts`  |
| Row locking          | Absent                                                                          | —                                                |
| Optimistic locking   | Absent                                                                          | —                                                |
| Pessimistic locking  | Absent                                                                          | —                                                |
| Views                | Migration ops (`createView`, materialized)                                      | `ops/views.ts`                                   |
| Stored procedures    | Absent as first-class; raw SQL in migrations only                               | —                                                |
| Temporary tables     | Via Kysely schema in migrations (not audited in detail)                         | `migrations/*`                                   |
| Database functions   | Absent as first-class                                                           | —                                                |
| Read/write splitting | Absent                                                                          | —                                                |
| Extensions           | `createExtension`/`dropExtension`, PGlite contrib registration                  | `ops/extensions.ts`, `dialect/pglite.ts`         |

## Essential for v1 (recommendation)

1. Public raw-SQL escape hatch (`db.raw` / `sql` tag re-export) with a clearly
   named unsafe boundary. **Still open.**
2. `upsert`/`onConflict` on the builder, implemented atomically. **`db.upsert`
   is race-safe; a builder `onConflict` is still open.**
3. `paginate` helper (length-aware) and a stable `cursorPaginate`.
   **`paginate` is implemented; cursor pagination is still PK paging.**
4. `min` terminal and consistent aggregate return types. **Done.**
5. Row locking (`forUpdate`, `forShare`) for transaction correctness. **Done.**
6. `whereRaw`/`orWhere` groups parity and `whereColumn`. **Groups exist; raw and
   column-comparison helpers are still open.**

## Important, deferrable

- CTEs/window functions (can be raw SQL first).
- Pivot payload hydration.
- Read/write splitting.
- Stored procedures/functions.

## Not needed

- A generic SQL AST for every Postgres feature; Kysely + raw SQL covers them.

## Architectural readiness

The `QueryState`/grammar split can carry these features, but the mutable-state
model makes each addition riskier. Fix state ownership first, then extend.

Score: **6/10**.
