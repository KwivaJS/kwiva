# 09 — Transactions and consistency

**Status:** Verified from source; consequences are interpretation grounded in
Postgres semantics.

## Implementation

`runtime/transaction.ts`:

- Ambient transaction via `AsyncLocalStorage<AnyDb>` (`ambientTx`).
- `getDb()` returns the ambient transaction or the ambient Kysely.
- `transaction(fn)`:
  1. If an ambient transaction exists → `inSavepoint(existing, fn)`.
  2. Else if a `@kwivajs/core` transaction scope exists → run `fn` directly in
     that scope (join the outer transaction).
  3. Else → `inRoot(fn)`.
- `inRoot`: `runInTransaction(uuid, ...)`, `startTransaction().execute()`, run
  `fn`, commit, flush commit callbacks; on error rollback, flush rollback
  callbacks, rethrow.
- `inSavepoint`: `db.savepoint(name).execute()`, run `fn` in a new core scope,
  release savepoint, adopt callbacks into the parent; on error rollback to
  savepoint, release, flush rollback callbacks, rethrow.

`@kwivajs/core` owns the callback scope (`packages/core/src/context/transaction-als.ts`):
`onTransactionCommit` / `onTransactionRollback`, flushed by `@kwivajs/data`.
Nested scopes are adopted by the parent on savepoint success.

## PGlite vs Bun SQL

| Behavior                     | PGlite                                                         | Bun SQL                                                                                    |
| ---------------------------- | -------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| Root transaction             | Works (Kysely PGliteDriver)                                    | Works (BEGIN/COMMIT)                                                                       |
| Nested transaction/savepoint | Works (driver implements savepoints)                           | **Throws**: driver has no savepoint methods; Kysely `RuntimeDriver` raises "not supported" |
| Commit-after-error detection | Kysely PGlite driver throws `AbortedTransactionError` on 25P02 | **Not detected**; COMMIT of an aborted tx returns ROLLBACK and Kwiva reports success       |
| Isolation levels             | Kysely settings reach PGlite's BEGIN                           | `begin isolation level ...` string built from Kysely-validated values                      |
| Rollback failure             | Propagates                                                     | Propagates, connection still released                                                      |
| Post-commit callbacks        | Flushed after commit                                           | Flushed after commit (even for an aborted transaction)                                     |

Evidence: `runtime/transaction.ts`, `dialect/bun-sql.ts:99-129`,
Kysely `dist/driver/runtime-driver.js:78-95`, `dist/dialect/pglite/pglite-driver.js:104-121`,
`dist/dialect/postgres/postgres-driver.js:62-69`, and the PGlite-only test
`src/tests/integration/dialect.integration.test.ts:30-91`.

## Edge cases

- **Queries after completion:** Kysely's `NotCommittedOrRolledBackAssertingExecutor`
  prevents queries through a controlled transaction after commit/rollback
  (Kysely `kysely.js:1104-1144`). A captured ambient `trx` is still guarded.
- **Escaping the ALS scope:** storing a `trx` and using it outside the callback
  still works until Kysely marks it committed; queries started in a detached
  async context after commit throw from Kysely.
- **Savepoint failure:** if `releaseSavepoint` fails, the code attempts rollback, then release again, flushes rollback callbacks, rethrows.
- **Callback ordering:** commit callbacks run after commit; rollback callbacks
  run on rollback. Savepoint callbacks are adopted on success and dropped after
  rollback.
- **Partial failures:** per-statement errors inside a transaction leave the
  Postgres transaction aborted until rollback/savepoint; on Bun SQL this state is
  invisible to the ORM (see commit defect).
- **Accidental queries outside the transaction:** `getDb()` falls back to the
  ambient Kysely when no ALS store exists; a detached promise can silently run
  outside the transaction. ALS context is captured at call time, so
  `await transaction(async () => { void someDetachedCall(); })` can escape.

## Verdict

The ALS design is good and PGlite behaves correctly. Bun SQL transaction
completion is not production-safe. **Fix the driver and add tests before
trusting the production path.**

Score: **4/10** overall (PGlite ~8, Bun SQL ~2).
