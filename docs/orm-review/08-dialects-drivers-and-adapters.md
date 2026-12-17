# 08 — Dialects, drivers and adapters

**Status:** Verified against installed Kysely 0.29.9 driver contracts.

## Boundary

```mermaid
graph TD
  ORM["ORM semantics: model, query grammar, relations, hydration"]
  K["Kysely: query compiler, schema builder, introspection"]
  A["Kwiva dialect layer (packages/data/src/dialect)"]
  P["PGliteDialect (Kysely first-party) → PGlite WASM Postgres"]
  B["BunSqlDialect (vendored) → Bun SQL pool → Postgres"]

  ORM --> K
  K --> A
  A --> P
  A --> B
```

Kysely is never exposed to app code. `dialect/kysely.ts` is the only adapter
and re-exports selected Kysely primitives internally (not from the package
barrel) for migrations and query types.

## Bun SQL dialect (custom)

`dialect/bun-sql.ts`:

- `BunSqlConnection` wraps a reserved Bun connection; `executeQuery` calls
  `client.unsafe(sql, parameters)`, strips the array's `command`/`count` extras
  by spreading rows, and derives `numAffectedRows` for insert/update/delete/merge
  from `count`.
- `streamQuery` executes fully then yields row by row (not true streaming).
- `BunSqlDriver`: `init` creates `new SQL(url)` or `new SQL(options)`;
  `acquireConnection` reserves and optionally runs `onCreateConnection`;
  `beginTransaction` emits `begin [isolation level ...] [access mode]`;
  commit/rollback emit raw commands; `releaseConnection` calls `release()`;
  `destroy` closes the client.

## Kysely contract comparison

| Contract                                                 | Kysely's Postgres driver                                                     | Kwiva Bun driver                                      | Status                    |
| -------------------------------------------------------- | ---------------------------------------------------------------------------- | ----------------------------------------------------- | ------------------------- |
| `init`                                                   | creates pool                                                                 | creates `SQL`                                         | OK                        |
| `acquireConnection`                                      | caches connection per client, calls `onCreateConnection` once per connection | reserves and calls `onCreateConnection` every acquire | Deviation                 |
| `beginTransaction`                                       | `start transaction isolation level ... access mode ...` when settings exist  | `begin isolation level ...` / `begin read only`       | Works; different spelling |
| `commitTransaction`                                      | throws `AbortedTransactionError` when the tag is `ROLLBACK`                  | does not inspect the tag                              | **Defect**                |
| `rollbackTransaction`                                    | marks connection for discard on failure                                      | ignores                                               | Minor                     |
| `savepoint` / `rollbackToSavepoint` / `releaseSavepoint` | implemented via compiled savepoint SQL                                       | **not implemented**                                   | **Blocker**               |
| `releaseConnection`                                      | releases with discard flag                                                   | plain release                                         | Minor                     |
| `destroy`                                                | ends the pool                                                                | closes the client (even if injected)                  | Ownership ambiguity       |
| `streamQuery`                                            | cursor-based                                                                 | full buffer then yield                                | **Defect for large sets** |
| `cancelQuery` / `killSession`                            | implemented                                                                  | absent                                                | Gap                       |

Evidence: `packages/data/src/dialect/bun-sql.ts`; Kysely
`dist/dialect/postgres/postgres-driver.js`, `dist/driver/runtime-driver.js`,
`dist/driver/driver.d.ts`, `dist/driver/database-connection.d.ts`.

## PGlite dialect

`dialect/pglite.ts` constructs Kysely's first-party `PGliteDialect` with a real
PGlite instance. It is not routed through Bun SQL. PGlite's Kysely driver
provides transactions and savepoints, and the adapter declares a single
connection. Correct by design. The only Kwiva-specific issue is the module-level
`ambient` PGlite handle used by other packages (`getPglite()`).

## Database-specific capabilities

Both drivers are Postgres, so one grammar (`grammars/pg.ts`) and one migration
surface serve both. Differences are handled by `migrations/capability.ts`
(version, available extensions, driver kind) and by explicit post-commit phases
for CONCURRENTLY/VACUUM. The capability probe infers the driver kind from
`getPglite()`, which is wrong when both drivers exist in one process
(`capability.ts:54-82`).

## Verdict

The separation is correct and worth keeping. The Bun driver is an incomplete
Kysely driver. **Fix the driver; retain the PGlite path.**

Score: **8/10** PGlite, **3/10** Bun SQL.
