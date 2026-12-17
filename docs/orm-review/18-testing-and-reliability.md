# 18 — Testing and reliability

**Status:** Verified inventory from the test files; coverage judgments are
interpretation.

## Existing tests in `packages/data`

Integration (PGlite, in-memory): `attributes`, `dialect`, `fluent`, `integrity`,
`migrations`, `model-events`, `models`, `query`, `relations`,
`relations-contract`, `relations-deep`, `relations-pivot`, `relations-query`,
`rest`, `search`, `seeders`.

Type tests: `eloquent-parity`, `model-registry`, `relations-contract`.

Unit tests: `define-model`, `search/*`, `rest/parse-rest-query`,
`rest/routes`, `runtime/db`, `dialect/kysely`, `migrations/*` (capability,
define-migration, render, advanced ops, model ops).

## Coverage matrix

| Area             | Covered                                | Missing                                                                         |
| ---------------- | -------------------------------------- | ------------------------------------------------------------------------------- |
| Model definition | yes (unit + type)                      | IR immutability/mutation                                                        |
| Query building   | yes (integration)                      | builder reuse after terminal; shared state via `select()`                       |
| SQL compilation  | indirectly via PGlite                  | explicit SQL snapshots for edge nodes                                           |
| Driver/adapter   | PGlite only                            | **Bun SQL: none**                                                               |
| Transactions     | root + nested on PGlite                | **Bun SQL savepoints, commit abort, isolation levels, detached async**          |
| Relations        | broad (contract/deep/pivot/query)      | large parents, parameter limits, pivot payloads, FK overrides                   |
| Eager loading    | yes (query listener likely)            | performance/query-count benchmarks, parallelism                                 |
| Migrations       | yes (integration)                      | concurrent lock test, post-commit failure, missing-file rollback, drift columns |
| Concurrency      | none                                   | parallel queries, connection exhaustion, deadlock                               |
| Performance      | none                                   | all scenarios                                                                   |
| Security         | partial (tenant, REST auth presumably) | `__proto__` mass assignment, raw identifier misuse, cross-tenant whereHas       |
| Data types       | partial (bigint save)                  | cross-driver type parity matrix                                                 |
| Resource cleanup | partial                                | connection leak on reconfigure, shutdown with inflight queries                  |

## Test quality notes

- Tests run against a real embedded Postgres (PGlite), not mocks: strong.
- Each test file gets a fresh in-memory instance (`tests/helpers.ts`), with truncation between tests: hermetic.
- The production driver is never instantiated: a serious blind spot.
- Type tests exist but do not cover `create()` requiredness or eager-loaded properties.

## Required regression scenarios (proposal)

1. Bun SQL driver against real Postgres in CI: CRUD, savepoints (nested rollback keeps outer), commit-after-error throws, pool max honored with a URL config.
2. Concurrent `upsert` of the same key → exactly one row.
3. Two concurrent migrations → one applies, the other waits or fails cleanly.
4. `onlyTrashed()->delete()` semantics asserted.
5. Nested JSON mutation detected as dirty.
6. `JSON.stringify(model)` with a bigint field.
7. Builder reuse: `q.first(); q.get()` returns all rows.
8. `select()` derivative does not mutate the base builder.
9. `where("camelCaseField")` throws a helpful error instead of emitting a bad column.
10. Cross-tenant `whereHas`/`withCount` never returns other tenants' rows.
11. `save()` on a row deleted concurrently reports failure.
12. Connection leak check: configure twice, close once, assert both closed.
13. Parameter-limit bulk insert behavior.
14. REST body with `__proto__` does not pollute.
15. Morph/pivot correctness across both drivers.

## Strategy

- Unit: state transitions, naming, casts, diff.
- Type tests: `expectTypeOf` for create/find/select/relations.
- SQL snapshot tests: compile the grammar against a fake DB and assert SQL + params.
- Integration: the same suite on PGlite and real Postgres (CI service container).
- Transaction/concurrency: parallel tasks, forced errors, savepoints, deadlock retry.
- Performance regression: the harness from document 16 with committed budgets.

## Verdict

Broad functional coverage on one driver; production-path and non-functional
coverage is thin. Score: **5/10**.
