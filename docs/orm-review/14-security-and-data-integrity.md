# 14 — Security and data integrity

**Status:** Findings verified from source; severity and mitigations are
interpretation.

## SQL injection

- Values are parameterized throughout the grammar via Kysely expressions
  (`query/grammars/pg.ts`). FTS terms are bound; language is used as a
  `regconfig` cast with a sanitized identifier in migrations
  (`migrations/searchable.ts:27-45`).
- Raw boundaries are explicit but not type-distinguishable: `where("column", ...)`,
  `join(table, left, right)`, `SubQuery.from/where/orderBy`, `select("column")`,
  `orderBy("column")`, `withAggregate(column)` accept arbitrary strings
  (`query/naming.ts:54-67`, `clauses/join.ts`, `subquery.ts`).
- Table and column identifiers are always quoted by Kysely; a malicious
  identifier cannot break out of quoting, but it can reference unintended
  objects if user input reaches those arguments. **Applications must never
  pass user input as a raw identifier.**

## Findings

| ID     | Severity | Finding                                                                                                                                                                                                              | Affected symbols                                                 | Scenario                                                                                                                              | Mitigation                                                                                      | Layer            |
| ------ | -------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- | ---------------- |
| SEC-01 | High     | Aborted transaction commits silently on Bun SQL; afterCommit callbacks run                                                                                                                                           | `dialect/bun-sql.ts` commitTransaction; `runtime/transaction.ts` | A statement error is caught inside a transaction; COMMIT returns ROLLBACK; the app believes the write committed and dispatches events | Inspect COMMIT tag; throw `AbortedTransactionError`; flush commit callbacks only on real commit | data driver      |
| SEC-02 | High     | Nested transactions throw on Bun SQL                                                                                                                                                                                 | same                                                             | Any `model.save()` inside `transaction()` on Postgres fails                                                                           | Implement savepoint methods                                                                     | data driver      |
| SEC-03 | High     | Non-atomic upsert can race and overwrite/create wrong rows                                                                                                                                                           | `runtime/db.ts` upsert                                           | Two concurrent seeders/requests with the same match                                                                                   | `INSERT ... ON CONFLICT` + unique key, or `SELECT ... FOR UPDATE`, plus tenant in the predicate | data             |
| SEC-04 | High     | Tenant predicate mismatch in relation plans can silently drop tenancy                                                                                                                                                | `relations/plans.ts:65-75`                                       | tenantField declared as a relation alias → `columnName(alias)` instead of the FK column; cross-tenant `whereHas`/`withCount`          | Resolve the tenant field through `tenantFieldOf` and the binding map                            | data             |
| SEC-05 | Medium   | `onlyTrashed()->delete()` hard-deletes                                                                                                                                                                               | `query/actions/write.ts:61-91`                                   | A developer intending to purge trashed rows vs. soft-delete them gets the opposite of the usual expectation                           | Make delete always soft-delete when enabled; use forceDelete explicitly                         | data             |
| SEC-06 | Medium   | Mass assignment is enforced only through `filterInput` on create/update paths; `Object.assign(instance, ...)` in `persistUpdate` runs after filtering but direct instance property assignment is unguarded by design | `instance/hydrate.ts:16-27`, `persist.ts:158-164`                | App code that does `Object.assign(model, req.body)` bypasses guards                                                                   | Document; REST path already sanitizes                                                           | application      |
| SEC-07 | Medium   | REST body cannot set belongsTo FK aliases; unknown errors leak raw messages                                                                                                                                          | `rest/routes.ts:127-137,374-378`                                 | Cannot create related rows through REST; internal errors exposed in responses                                                         | Extend assignable set to relation FKs; map unknown errors to a generic message                  | data             |
| SEC-08 | Medium   | No optimistic locking / affected-row check                                                                                                                                                                           | `instance/persist.ts`                                            | Lost updates, delete-then-save resurrects nothing but reports success                                                                 | Add `WHERE pk AND updated_at = ?` option or row-count check                                     | data             |
| SEC-09 | Medium   | Migration runner has no advisory lock                                                                                                                                                                                | `migrations/runner.ts:101-149`                                   | Two deploy workers run DDL concurrently                                                                                               | `pg_advisory_lock` around the run                                                               | data             |
| SEC-10 | Medium   | `mapDbError` exposes a generic INTERNAL with `cause`; REST returns `error.message` (generic) but the cause may be logged with sensitive SQL elsewhere                                                                | `dialect/kysely.ts:21-39`                                        | Error disclosure depends on the logger                                                                                                | Keep messages generic; never log parameters containing secrets                                  | data/application |
| SEC-11 | Low      | Prototype pollution: `filterInput`/hydration copy own enumerable keys; a `__proto__` own key assigned via `Object.assign` is a setter on Object.prototype and could alter the instance prototype                     | `instance/hydrate.ts:16-27,119`                                  | Attacker-controlled JSON body with `__proto__` field                                                                                  | Block `__proto__`/`constructor`/`prototype` keys in `filterInput` and REST sanitization         | data             |
| SEC-12 | Low      | `getPglite()` leaks the last PGlite instance process-wide to other packages                                                                                                                                          | `dialect/pglite.ts:41-64`                                        | Cross-app confusion in a multi-app process                                                                                            | App-owned handle                                                                                | data             |

## Data integrity

- FK enforcement exists when migrations create constraints; the test schema sync creates belongsTo FKs but pivot FKs are not created.
- Cascades are database-level only when the migration declares them; the ORM does not cascade deletes.
- Soft-delete consistency: restore deletes the property; `onlyTrashed` + delete purge semantics are surprising; relation loaders respect soft-delete through target scopes.
- Tenant isolation: query-level scope exists, but it is opt-in (`tenant(id)`) unless services set it; REST requires a tenant for tenant-scoped models. No row-level security enforcement in the ORM (migration ops can create policies).
- Transactions: PGlite correct; Bun SQL incomplete.
- Concurrency: no locking primitives exposed.

## Safe defaults

Good: REST requires an authenticated actor, tenant when scoped, permission when declared; bodies are filtered; values are parameterized; raw SQL is not public; global statements are per migration transaction.

Weak: production driver correctness, tenant scope completeness, upsert atomicity, no RLS integration.

Score: **6/10**.
