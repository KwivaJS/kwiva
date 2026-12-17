# 24 — Implementation roadmap

**Status (2026-12-15):** Phases 1–3 and parts of 2, 4 and 5 are implemented;
see [25-hardening-log.md](25-hardening-log.md) for the exact list and the
verification run. The one mandatory gap is the real-Postgres CI lane. The plan
below is kept as the original sequencing record.

**Status:** Recommendation. Ordered by dependency and risk: correctness and
transaction safety first, advanced features and micro-optimizations last.

## Phase 0 — Guardrails (1–2 days)

| Task                            | Details                                                                                                                                                                                                       |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| P0.1 Real-Postgres CI lane      | Add a CI job with a Postgres service container; run the existing integration suite against `driver: "postgres"`. **Acceptance:** the suite runs and the known driver gaps fail visibly.                       |
| P0.2 Driver conformance tests   | Savepoints (nested rollback keeps outer), commit-after-error throws, pool max honored from a URL config, concurrent queries, connection release. **Affected:** `packages/data/src/dialect/bun-sql.ts`, tests. |
| P0.3 Baseline benchmark harness | Implement the scenarios in `16-performance-baseline.md`; commit raw results. No optimization in this phase.                                                                                                   |

Risk: low. Breaking: none.

## Phase 1 — Production driver and transactions

| Task                         | Details                                                                                                                                                                                 |
| ---------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| P1.1 Implement savepoints    | In `BunSqlDriver`: `savepoint`, `rollbackToSavepoint`, `releaseSavepoint` using `compileQuery(parseSavepointCommand(...), createQueryId())` (`kysely/dist/parser/savepoint-parser.js`). |
| P1.2 Commit-tag detection    | Return `command` from `executeQuery` (do not strip it), and in `commitTransaction` throw `AbortedTransactionError` when the tag is `ROLLBACK`.                                          |
| P1.3 Pool options            | `new SQL({ url, ...poolOptions })`; map `connectionTimeout`; validate config at runtime.                                                                                                |
| P1.4 Connection ownership    | Do not close caller-injected clients; honor discard on broken connections; implement cancellation if Bun supports it.                                                                   |
| P1.5 Migration advisory lock | Wrap `migrate`/`migrateDown` in `pg_advisory_lock` (or use Kysely's adapter lock); add a concurrency test.                                                                              |
| P1.6 Streaming decision      | Implement Bun cursor streaming if available; else document that `cursor()` is paged and rename if needed.                                                                               |

Acceptance: the Postgres lane passes the same transactional/relation tests as
PGlite. Risk: medium (driver internals). Breaking: none (behavioral fixes).

## Phase 2 — State and metadata correctness

| Task                       | Details                                                                                                                                         |
| -------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| P2.1 Immutable query state | Each clause returns a new builder with a frozen shallow-copied state; terminals never mutate. Update `select`, `first`, `value`, `chunk` reuse. |
| P2.2 Field-ref typing      | Either translate string field keys through the binding (preferred) or restrict string refs to raw columns in the type system.                   |
| P2.3 Metadata caches       | Cache `tableColumns`, `kinds`, `dataKeys`, relation descriptors on the `BoundModel` at definition/registration.                                 |
| P2.4 Deep JSON snapshots   | Clone JSON field values at snapshot time (or hash) so nested mutation is dirty.                                                                 |
| P2.5 Bigint serialization  | Serialize bigint as string (or number when safe) in `toJSON`.                                                                                   |
| P2.6 App-owned database    | Add a `Database` handle to `AppContext`; remove module ambient state; one PGlite per app; close on shutdown.                                    |

Acceptance: builder-reuse and nested-JSON tests pass; two apps with different DBs boot in one process. Risk: medium. Breaking: builder identity changes (documented).

## Phase 3 — Persistence and integrity

| Task                           | Details                                                                                                                     |
| ------------------------------ | --------------------------------------------------------------------------------------------------------------------------- |
| P3.1 Atomic upsert             | `INSERT ... ON CONFLICT` (requires a unique key) or `SELECT ... FOR UPDATE`; tenant predicate always included.              |
| P3.2 Affected-row verification | Instance update/delete checks the returned row count; optional optimistic lock column.                                      |
| P3.3 Hook semantics            | `before*` can cancel; `after*` only after a real write; bulk `insert` fires hooks or documents the difference.              |
| P3.4 Delete semantics          | `delete()` always soft-deletes when enabled; `forceDelete()` purges; restore sets null.                                     |
| P3.5 Error mapping             | Add 23514 (check), 40P01 (deadlock), 40001 (serialization), 57014 (timeout), 08xxx (connection) with bounded retry helpers. |
| P3.6 `__proto__` guard         | Filter dangerous keys in `filterInput` and REST body sanitization.                                                          |

Acceptance: concurrency tests show one upsert row, lost-update detection, correct delete semantics.

## Phase 4 — Relations and advanced query

| Task                        | Details                                                                                                                                 |
| --------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| P4.1 Relation scopes        | Use the same scope pipeline (including global scopes) in `whereHas`/`withCount` and eager loads.                                        |
| P4.2 Tenant resolution      | Resolve the tenant field through `tenantFieldOf` + binding in plans.                                                                    |
| P4.3 Parallel eager loads   | `Promise.all` independent relation groups; chunk parent IDs.                                                                            |
| P4.4 Pivot fidelity         | Attach pivot columns; apply constraints; honor `withPivot`.                                                                             |
| P4.5 Relation key overrides | Honor `foreignKey`, `localKey`, `through` from the IR; expose them in the DSL.                                                          |
| P4.6 Query surface          | `min`, `paginate`, `cursorPaginate`, `forUpdate`/`forShare`, `whereRaw`/`whereColumn`, `orWhereIn` etc., builder `upsert`/`onConflict`. |
| P4.7 Raw API                | Public `db.raw` (sql tag) with an explicit unsafe name.                                                                                 |

Acceptance: relation/query tests on both drivers; type tests for new methods.

## Phase 5 — Migrations and drift

| Task                     | Details                                                                                            |
| ------------------------ | -------------------------------------------------------------------------------------------------- |
| P5.1 Ledger checksums    | Store a hash; warn/fail on modified applied migrations.                                            |
| P5.2 Drift completeness  | Detect column type/nullability/default, FKs, dropped indexes/columns (report only), search vector. |
| P5.3 Rollback controls   | `migrateDown(steps                                                                                 | batch)`, missing-file handling. |
| P5.4 Status purity       | `migrateStatus` does not create the ledger (or documents it).                                      |
| P5.5 Production guidance | Expand-and-contract helpers, destructive-op guard, docs.                                           |

Acceptance: drift tests for each detectable change; lock test from P1.5.

## Phase 6 — Performance

| Task                            | Details                                                                                                           |
| ------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| P6.1 Re-run the benchmark suite | Compare against the P0.3 baseline; publish medians.                                                               |
| P6.2 Hydration                  | Prototype-level relation getters; avoid per-instance defineProperty.                                              |
| P6.3 Save cost                  | Optional single-statement save without an explicit transaction when no hooks need atomicity; keep atomic default. |
| P6.7 Eager-load copies          | Load against raw rows, not spread instances.                                                                      |
| P6.8 Bun result copy            | Avoid `[...result]` when possible.                                                                                |

Acceptance: measured improvements, no regression elsewhere. Do not optimize
without the baseline.

## Phase 7 — Documentation and v1 freeze

- API reference regeneration (`bun run api:reference`).
- Migration guide for builder immutability and create requiredness.
- Driver matrix and known limitations.
- Freeze the v1 ORM scope; mark post-v1 items (named connections, read/write
  split, UoW, new dialects).

## Sequencing summary

```mermaid
graph LR
  P0[Guardrails] --> P1[Driver + transactions]
  P1 --> P2[State + metadata]
  P2 --> P3[Persistence + integrity]
  P3 --> P4[Relations + query]
  P4 --> P5[Migrations + drift]
  P2 --> P6[Performance]
  P5 --> P7[v1 freeze]
  P6 --> P7
```

## Risks

- Immutable builders change internal calling patterns and scope chaining; do it
  behind the same public API.
- App-owned DB touches boot/tests broadly; land it after driver fixes.
- Deep JSON snapshots cost on large JSON payloads; measure before enabling
  globally (default: deep for `json` fields only).
- Real-Postgres CI adds infrastructure; it is mandatory before any production
  claim.
