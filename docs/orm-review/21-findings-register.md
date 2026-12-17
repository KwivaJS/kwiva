# 21 — Findings register

**Status:** Every finding is source-verified unless marked. Severity is the
reviewer's judgment. Response categories: RETAIN, FIX, OPTIMIZE, REFACTOR,
REDESIGN, REPLACE, REMOVE, DEFER.

| ID     | Severity | Finding                                                           | Evidence (file:line)                                                  | Response                   | Priority           |
| ------ | -------- | ----------------------------------------------------------------- | --------------------------------------------------------------------- | -------------------------- | ------------------ |
| D-01   | Critical | Nested transactions throw on Bun SQL (no savepoint methods)       | `dialect/bun-sql.ts:71-129`; Kysely `runtime-driver.js:78-95`         | FIX                        | P0                 |
| D-02   | Critical | Bun SQL driver has zero tests                                     | grep across `packages/data/src`                                       | FIX (add CI lane)          | P0                 |
| D-03   | Critical | Aborted transaction commits silently (no COMMIT tag check)        | `dialect/bun-sql.ts:42-61,114-116`; Kysely `postgres-driver.js:62-69` | FIX                        | P0                 |
| D-04   | High     | Pool options dropped when `url` set; `connectionTimeout` unmapped | `dialect/kysely.ts:54-86`; `bun-sql.ts:75-88`                         | FIX                        | P0                 |
| D-05   | High     | Migrations have no advisory lock                                  | `migrations/runner.ts:101-149`                                        | FIX                        | P0                 |
| D-06   | High     | Mutable/shared query-builder state                                | `builder.ts:59-98`; `where.ts:69`; `select.ts:28-38`; `read.ts:93-96` | REFACTOR                   | P1                 |
| D-07   | High     | String refs typed as field keys but treated as raw columns        | `naming.ts:54-67`; `builder.ts:40-43`                                 | FIX                        | P1                 |
| D-08   | High     | Dirty tracking misses in-place JSON mutation                      | `diff.ts:6-15`; `persist.ts:58-66`                                    | FIX                        | P1                 |
| D-09   | High     | Instances are not instances of the model class                    | `concerns/class.ts:47-49`; `instance/hydrate.ts:108-140`              | FIX or document            | P2                 |
| D-10   | High     | Global model registry + ambient DB/PGlite                         | `register.ts:18-19`; `kysely.ts:88-99`; `pglite.ts:41-64`             | REFACTOR                   | P1                 |
| D-11   | High     | `configureDatabase` leaks the previous instance                   | `kysely.ts:96-99`                                                     | FIX                        | P1                 |
| D-12   | High     | "Frozen" IR is mutable at runtime                                 | `class.ts:22-38`; `statics.ts:85-94`                                  | FIX                        | P1                 |
| D-13   | High     | Relation sub-selects ignore target global scopes                  | `relations/plans.ts:51-77`                                            | FIX                        | P1                 |
| D-14   | High     | Tenant column mismatch in relation plans                          | `plans.ts:65-75`; `partition.ts:45-66`                                | FIX                        | P0 (tenant safety) |
| D-15   | High     | `onlyTrashed()->delete()` hard-deletes                            | `actions/write.ts:61-91`                                              | FIX or document            | P2                 |
| D-16   | High     | `toJSON` leaves bigint → JSON.stringify throws                    | `instance/serialize.ts:14-20`                                         | FIX                        | P1                 |
| D-17   | High     | `upsert` read-then-write is not atomic                            | `runtime/db.ts:22-48`                                                 | REDESIGN                   | P1                 |
| D-18   | High     | No optimistic locking / affected-row check                        | `instance/persist.ts:87-100,166-210`                                  | FIX                        | P2                 |
| D-19   | High     | Aggregates lose bigint precision via Number                       | `actions/aggregates.ts:49-53,127-131`                                 | FIX                        | P2                 |
| D-20   | High     | `streamQuery` buffers everything (no real streaming)              | `dialect/bun-sql.ts:63-68`                                            | FIX or document            | P2                 |
| D-21   | Medium   | Eager loading sequential + per-relation instance copies           | `relations/planner.ts:39-56`                                          | OPTIMIZE                   | P2                 |
| D-22   | Medium   | `dataKeys`/`tableColumns` rebuilt per call                        | `internals.ts:24-26`; `compiler.ts:168-192`                           | OPTIMIZE                   | P1                 |
| D-23   | Medium   | Per-instance relation getters                                     | `instance/hydrate.ts:121-132`                                         | OPTIMIZE                   | P2                 |
| D-24   | Medium   | Pivot loader bypasses binding; no pivot data                      | `many-to-many.ts:38-42`; `polymorphic.ts:124-129`                     | OPTIMIZE                   | P3                 |
| D-25   | Medium   | Missing advanced query surface                                    | `query/clauses/*`, `actions/*`                                        | DEFER/FIX                  | P2                 |
| D-26   | Medium   | `where([...])` silently skips invalid entries                     | `where.ts:208-255`                                                    | FIX                        | P2                 |
| D-27   | Medium   | `with()` constraint callback runs twice                           | `select.ts:45-66,84-90`                                               | FIX                        | P3                 |
| D-28   | Medium   | `pluck` drops order/limit/offset                                  | `aggregates.ts:82-90`                                                 | FIX or document            | P3                 |
| D-29   | Medium   | Bulk `insert` bypasses hooks and returns nothing                  | `actions/read.ts:199-232`                                             | OPTIMIZE                   | P3                 |
| D-30   | Medium   | Delete returns true with 0 rows; hooks fire without a write       | `persist.ts:69-105,166-210`                                           | FIX                        | P2                 |
| D-31   | Medium   | Restore deletes `deletedAt` instead of nulling                    | `persist.ts:267`                                                      | FIX                        | P3                 |
| D-32   | Medium   | Error mapping only covers 3 PG codes; no retry                    | `kysely.ts:21-39`                                                     | FIX                        | P2                 |
| D-33   | Medium   | No runtime config validation; bad driver silently PGlite          | `kysely.ts:42-52`                                                     | FIX                        | P2                 |
| D-34   | Medium   | Capability kind inferred from ambient PGlite                      | `capability.ts:54-82`                                                 | FIX                        | P2                 |
| D-35   | Medium   | `migrateStatus` creates the ledger table                          | `runner.ts:152-175`                                                   | FIX                        | P3                 |
| D-36   | Medium   | `migrateDown` only last batch, no count                           | `runner.ts:177-231`                                                   | OPTIMIZE                   | P3                 |
| D-37   | Medium   | Partial drift detection (no types/FKs/drops)                      | `generate.ts:84-144`; `introspect.ts:66-70`                           | OPTIMIZE                   | P2                 |
| D-38   | Medium   | `onCreateConnection` runs per acquire, not per connection         | `bun-sql.ts:90-97`                                                    | FIX                        | P3                 |
| D-39   | Medium   | Injected client is closed; discard semantics ignored              | `bun-sql.ts:122-128`                                                  | FIX                        | P2                 |
| D-40   | Medium   | No cancellation/killSession                                       | `bun-sql.ts:35-69`                                                    | FIX                        | P3                 |
| D-41   | Medium   | `create` accepts `Partial<InputOf>` (no required fields)          | `actions/read.ts:60`; `types.ts:306`                                  | FIX                        | P2                 |
| D-42   | Medium   | `firstOrCreate`/`updateOrCreate` race                             | `actions/read.ts:136-178`                                             | FIX                        | P2                 |
| D-43   | Medium   | REST can't set belongsTo FKs; raw error messages                  | `rest/routes.ts:127-137,374-378`                                      | FIX                        | P3                 |
| D-44   | Medium   | Partial-select instances may save without a PK                    | `select.ts:16-38`; `keys.ts:7-21`                                     | FIX                        | P2                 |
| SEC-11 | Low      | `__proto__` mass assignment not blocked                           | `instance/hydrate.ts:16-27`                                           | FIX                        | P2                 |
| D-45   | Low      | `exists()` hydrates instances                                     | `actions/read.ts:240-243`                                             | OPTIMIZE                   | P3                 |
| D-46   | Low      | `find()` swallows all 22P02 errors as not-found                   | `actions/read.ts:104-117`                                             | FIX                        | P3                 |
| D-47   | Low      | Relation handles recreated per access                             | `instance/hydrate.ts:83-92`                                           | OPTIMIZE                   | P3                 |
| D-48   | Low      | No public raw SQL escape hatch                                    | package `index.ts`                                                    | FIX (add explicit raw API) | P2                 |

## Resolution status (2026-12-15)

Implemented and verified by `tsc` + the package test suite (see
[25-hardening-log.md](25-hardening-log.md)):

- **Fixed:** D-01–D-08, D-10–D-18, D-21, D-22, D-24, D-25 (advanced surface:
  CTEs, unions, grouping/having, window functions, JSON operators, pagination,
  row locking), D-28–D-36, D-38–D-44, SEC-11 (see
  [25-hardening-log.md](25-hardening-log.md); D-10 keeps the documented
  deprecated `configureDatabase()` shim for CLI/tests).
- **Remaining, external:** D-20 (Bun SQL has no cursor API; chunked streaming
  implemented and documented).
- **Already resolved by the 2026-12-13 migration rewrite:** D-37 (comprehensive
  drift).
- **Assurance added:** stress suite and ORM benchmark baseline on both drivers.

## Counts

- Critical: 3
- High: 16
- Medium: 24
- Low: 6

## Dependencies between findings

- D-06 (builder state) precedes most query-surface extensions (D-25).
- D-01/D-03/D-04 (driver) precede any production claim and the transaction
  tests.
- D-10 (app-owned DB) precedes clean multi-app tests and `getPglite` removal.
- D-22 (metadata caching) should land with D-06 since both touch query setup.
- D-08 and D-16 are independent, small, and user-visible.
