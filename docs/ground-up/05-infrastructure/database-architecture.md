# Database architecture

> Connections, drivers, transactions, tenancy and lifecycle. Engine: Kysely sealed
> inside `@kwivajs/data`; drivers PGlite (dev/test) and Bun.SQL (production Postgres).

## 1. Layers

```
App code
  └─ @kwivajs/data   model DSL · query builder · migrations · relations
      └─ dialect/  Kysely adapter · PGlite driver · Bun.SQL driver · config
          └─ engines: kysely · @electric-sql/pglite · bun:sql
```

Kysely types never appear in public signatures.

## 2. Drivers

| Driver     | Use                | Notes                                 |
| ---------- | ------------------ | ------------------------------------- |
| `pglite`   | dev/test, embedded | file or in-memory; extensions opt-in  |
| `postgres` | production         | `Bun.SQL`; pool config                |
| `sqlite`   | **not v1**         | would require a second grammar; defer |

Driver selection is config, not app code. A missing driver dependency is a clear boot error naming the package to install.

## 3. Connection lifecycle

- The app instance owns the database handle (`AppContext.db`).
- No import-time connection; `createApp` connects during its infrastructure phase.
- Pool options: `max`, `idleTimeout`, `maxLifetime`, `connectionTimeout`
  (currently declared but not forwarded in the working tree).
- Health check at boot (one query) with a configurable timeout.
- `close()` destroys the pool / closes PGlite and clears every ambient pointer.
- Two apps in one process have independent handles; `getDb()` reads the current scope.

## 4. Transactions

```ts
await transaction(async (tx) => {
  await Post.create({ ... });
  await Audit.create({ ... });     // same tx via scope
});
```

- Root transaction opens a Kysely transaction inside a runtime scope.
- Nested calls create savepoints.
- Commit/rollback callbacks are flushed exactly once (`afterCommit` events,
  queued jobs).
- A transaction never spans an HTTP response; work after the response uses
  `afterCommit`.
- Isolation level configurable (default driver).

## 5. Tenancy

- Tenant is an explicit scope (`runWithTenant`), not a hidden global.
- Query builders apply the tenant column only when the model declares tenancy
  and the scope is active; otherwise a tenant-scoped model throws.
- Pivot/relation plans apply the same rule.
- Background jobs carry the tenant in their payload/scope.

## 6. Error mapping

| Postgres               | Kwiva                          |
| ---------------------- | ------------------------------ |
| `23505` unique         | `CONFLICT` with field if known |
| `23503` FK             | `CONFLICT`                     |
| `23502` not null       | `VALIDATION`/`CONFLICT`        |
| `57P01` admin shutdown | `UNAVAILABLE`                  |
| connection errors      | `UNAVAILABLE`                  |
| everything else        | `DATABASE` (500, logged)       |

Driver errors are never returned to the client raw.

## 7. Migrations

Owned by `@kwivajs/data`; ledger table, batches, per-migration transaction,
post-commit operations, capability probing. See `orm-architecture.md` §7.

## 8. Search

Postgres full-text search: generated `tsvector` column + GIN index, query via
`websearch_to_tsquery`, rank/headline optional. No separate search engine in v1.

## 9. Pooling and performance

- Prepared statements on.
- Streamed results for large reads (the Bun.SQL dialect must actually stream,
  not buffer).
- OFFSET pagination replaced by keyset/cursor for iteration.
- Query logging in dev only, with parameters redacted.
- `EXPLAIN` helper for debugging.

## 10. Rules

- One package writes SQL (`@kwivajs/data`).
- One SQL compiler (Kysely).
- No ORM engine imported by app code.
- No connection at import time.
- No process-global connection.
- Postgres-only in v1, stated honestly.

## 11. Open questions

- **Q-DB1.** Does v1 support read replicas? (Defer.)
- **Q-DB2.** Is SQLite worth a second grammar for local dev? (PGlite already gives embedded Postgres.)
- **Q-DB3.** Should migrations support concurrent index creation outside transactions by default? (Yes for production safety.)
