# 15 — Concurrency and resource management

**Status:** Source-verified; no stress tests were run.

## What is correct

- Transaction context uses `AsyncLocalStorage`, so concurrent async tasks each
  see their own transaction (`runtime/transaction.ts:30`).
- Queries inside a transaction are pinned to one connection by Kysely's
  `SingleConnectionProvider`.
- PGlite is single-connection; Kysely serializes access with its mutex because
  the adapter reports `supportsMultipleConnections = false`
  (`node_modules/kysely/dist/dialect/pglite/pglite-adapter.js`).
- Bun SQL uses the runtime pool; reserve/release is correct in the normal path.
- Kysely prevents queries through a committed/rolled-back controlled
  transaction (`kysely.js:1104-1144`).

## Hazards

| ID     | Hazard                                                                                       | Evidence                                   |
| ------ | -------------------------------------------------------------------------------------------- | ------------------------------------------ |
| CON-01 | Mutable query builders shared across async tasks corrupt each other's state                  | `builder.ts:59-60`, `select.ts:28-38`      |
| CON-02 | Detached async work can escape the transaction ALS context and run on the ambient connection | `getDb()` fallback, `transaction.ts:38-41` |
| CON-03 | Bun SQL savepoints missing → nested transactions throw under load                            | `bun-sql.ts`, `runtime-driver.js:78-95`    |
| CON-04 | Commit of an aborted transaction reports success                                             | `bun-sql.ts:114-116`                       |
| CON-05 | Broken connections are released to the pool without discard                                  | `bun-sql.ts:122-124`                       |
| CON-06 | No query cancellation/timeouts in the driver                                                 | `bun-sql.ts`                               |
| CON-07 | Ambient DB overwritten without closing → connection leak                                     | `kysely.ts:96-99`                          |
| CON-08 | PGlite ambient handle is "last opened wins"                                                  | `pglite.ts:41-55`                          |
| CON-09 | No locking API; concurrent updates race                                                      | `query/clauses`                            |
| CON-10 | Eager loading is sequential and copies every instance per relation                           | `relations/planner.ts:39-56`               |
| CON-11 | `streamQuery` buffers the whole result set                                                   | `bun-sql.ts:63-68`                         |

## Failure behavior

- **Connection failure:** Bun pool rejects; error maps to INTERNAL unless a PG
  code is present.
- **Network interruption:** same; no retry, no discard.
- **Query timeout:** only if the pool/driver raises; no server-side cancel.
- **Application shutdown:** `closeDatabase()` destroys the ambient Kysely. If a
  query is in flight, behavior depends on Bun SQL's `close` (not verified).
- **Rollback failure:** the error propagates; connection released; not discarded.
- **Large result sets:** fully materialized in memory (both drivers).
- **Bulk inserts:** one statement with all values; parameter count grows with
  rows × columns (Postgres limit 65535 parameters) → large batches fail.
- **Large eager loads:** large `IN` lists; same parameter limit risk.

## Resource lifecycle by driver

| Concern                   | Bun SQL          | PGlite                                      |
| ------------------------- | ---------------- | ------------------------------------------- |
| Pool / connection         | Bun SQL pool     | single connection                           |
| Per-query acquire/release | yes              | no-op                                       |
| Transaction pinning       | yes              | yes                                         |
| Shutdown                  | `client.close()` | `pglite.close()`                            |
| Leak on reconfigure       | yes              | yes (global overwritten, PGlite not closed) |
| Cancellation              | none             | none                                        |

## Verdict

The concurrency model is architecturally right (ALS + pinned connections) but
operationally incomplete. **Fix driver + add stress tests.** Score: **5/10**.
