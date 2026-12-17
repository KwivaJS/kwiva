# 16 — Performance baseline

**Status: MEASURED (median of 5 runs, 2026-12-15).** The harness is
`bench/orm.ts` (`bun run bench:orm`, `BENCH_RUNS=5`); raw results are committed
as `bench/orm-baseline.json` (PGlite) and `bench/orm-baseline-postgres.json`
(PostgreSQL 17.2 via Bun SQL). These are one development machine's medians:
treat them as a regression baseline, not a capacity claim.

## Methodology

- Real models and the real query pipeline; no mocks.
- In-memory PGlite by default, or a real PostgreSQL when
  `KWIVA_TEST_DATABASE_URL` is set.
- Warmup before sampling; each scenario runs 5 times (`BENCH_RUNS=5`) and the
  median of the per-run metrics is reported as p50/p95/p99 and ops/s.
- Each scenario seeds its own data; the graph scenarios use 20 authors × 5
  books.
- Not measured: startup, memory, allocations, or isolated phases
  (build/compile/execute/hydrate). Those require a finer harness and are a
  future extension.

## Results (ops/s, p50 ms)

| Scenario                       | PGlite         | PostgreSQL     |
| ------------------------------ | -------------- | -------------- |
| create (single insert)         | 713.9 / 0.731  | 2117.3 / 0.280 |
| find by id                     | 3152.5 / 0.239 | 7922.3 / 0.085 |
| select 100 rows                | 1311.4 / 0.711 | 2469.3 / 0.352 |
| where filter                   | 1298.8 / 0.685 | 2665.8 / 0.335 |
| update (dirty)                 | 5729.4 / 0.163 | 8146.7 / 0.089 |
| bulk insert 100                | 419.7 / 2.326  | 508.8 / 1.717  |
| eager load 20×5                | 647.9 / 1.226  | 1028.5 / 0.872 |
| whereHas count                 | 1752.1 / 0.465 | 2111.5 / 0.437 |
| paginate                       | 2098.7 / 0.404 | 2951.9 / 0.261 |
| window function                | 1001.5 / 0.879 | 1321.0 / 0.685 |
| transaction + nested savepoint | 1266.0 / 0.707 | 1044.3 / 0.701 |

The first single-run baseline was substantially noisier (e.g. 554 ops/s for
`select 100` on PGlite); the medians above supersede it. Do not attribute the
whole difference to optimization.

## Analysis (interpretation)

- Reads are generally faster on real PostgreSQL; the embedded PGlite pays WASM
  and single-connection serialization.
- Writes are dominated by the per-save transaction (BEGIN + statement +
  COMMIT); the nested-savepoint scenario adds SAVEPOINT/RELEASE and is of the
  same order on both drivers.
- Bulk insert scales with parameters per statement, not rows per round trip.
- Eager loading is two queries per relation depth; at this graph size instance
  hydration and relation wrapping are a large share.
- Window functions and pagination reflect the full ORM path, not raw SQL.

## Optimizations landed with this baseline

- Column-kind maps, table/column maps and data-key lists cached per model.
- `exists()` no longer hydrates instances.
- Save reuses the detached original snapshot instead of cloning it; snapshots
  deep-copy only JSON-ish attributes.
- Bulk insert batches by parameter budget.
- Eager loading chunks parent ID sets at 1000.
- Bun driver no longer copies every row array.

## Phase isolation (median per operation)

One read split into compile (Kysely), execute (driver + database) and hydrate
(rows → instances):

| Phase                           | PGlite   | PostgreSQL |
| ------------------------------- | -------- | ---------- |
| select100 :: compile            | 0.004 ms | 0.003 ms   |
| select100 :: execute            | 0.493 ms | 0.150 ms   |
| select100 :: hydrate (100 rows) | 0.143 ms | 0.112 ms   |
| where :: compile                | 0.006 ms | 0.006 ms   |
| where :: execute                | 0.491 ms | 0.164 ms   |
| where :: hydrate (rows)         | 0.138 ms | 0.106 ms   |

Conclusion: **SQL compilation is negligible** (<2% of execution), so a
prepared-statement cache is not justified. Database execution dominates.
Hydration is a real but sub-millisecond share for 100 rows. The meaningful
remaining lever is the per-save transaction round trips, not micro-optimizing
the compiler or accessors.

## Known avoidable costs (from the source audit)

| Area           | Cost                                                                                          |
| -------------- | --------------------------------------------------------------------------------------------- |
| Save           | One transaction per save (3 round trips).                                                     |
| Query terminal | Binding maps and kinds are cached per model.                                                  |
| Hydration      | Per row: cast walk, assign, snapshot. Accessors and relation getters are per model prototype. |
| Eager load     | Sequential per depth, parallel across relations; parent sets chunked at 1000.                 |
| Bun SQL        | `streamQuery` materializes by necessity (no cursor API).                                      |

## Regression use

Run `bun run bench:orm` on the same machine before/after a change and compare
the committed JSON. A >20% regression on any scenario should be explained.

```

```
