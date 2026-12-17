# 07 — Connections and connection management

**Status:** Verified from source.

## Configuration

`DatabaseConfig` (`dialect/config.ts:20-42`): `driver: "pglite" | "postgres"`,
`dataDir`, `url`, host/port/database/username/password, `pool`
(`max`, `idleTimeout`, `connectionTimeout`, `maxLifetime`), `enums`,
`extensions`.

- Default connection: there is no named-connection registry. There is one
  ambient database plus an optional app-owned handle on `AppContext.database`
  (`dialect/kysely.ts:88-122`). "Multiple named connections" is **not
  implemented** as a registry; multiple apps each with their own handle is the
  supported shape.
- Environment config: Bun SQL auto-detects `DATABASE_URL`/`PG*` when no URL or
  host is given (`bun-sql.ts:75-88`).
- Validation: TypeScript union only; at runtime any non-`"postgres"` value falls
  back to PGlite (`kysely.ts:45-48`). No early failure.

## Connection manager

- `configureDatabase(config)` creates a Kysely instance and stores it in
  module-level `ambient`; it overwrites without closing the previous one
  (`kysely.ts:96-99`).
- `getKysely()` prefers `currentContext()?.database` (structural seam) and falls
  back to ambient; it throws a helpful error when neither exists
  (`kysely.ts:111-122`).
- `closeDatabase()` destroys the ambient instance and clears config
  (`kysely.ts:125-131`).
- Per query outside a transaction, Bun SQL reserves and releases a pooled
  connection (`bun-sql.ts:90-97,122-124`). Inside a transaction, Kysely pins the
  connection through `SingleConnectionProvider`.

## Pooling and concurrency (what is actually provided)

| Concern             | Bun SQL                                                              | PGlite                                                                                           |
| ------------------- | -------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| Pool                | Native Bun SQL pool (max, idleTimeout, maxLifetime)                  | None — single connection                                                                         |
| Concurrency         | Pool-level                                                           | Serialized by Kysely's `ConnectionMutex` (adapter reports `supportsMultipleConnections = false`) |
| Waiting/queue       | Bun pool                                                             | Mutex                                                                                            |
| Timeouts            | Bun pool options (but `connectionTimeout` is not forwarded by Kwiva) | n/a                                                                                              |
| Release             | `reserve()`/`release()` per query/transaction                        | no-op                                                                                            |
| Leaks               | Broken connections are released without discard                      | n/a                                                                                              |
| Transaction pinning | Yes, via reserve + Kysely single-connection provider                 | Yes                                                                                              |

## Lifecycle

- Init: lazy on first query via Kysely `RuntimeDriver`.
- Health checks: none.
- Shutdown: `closeDatabase()` → Kysely `destroy()` → Bun `client.close()` or
  PGlite close.
- Reinitialization: possible, but the previous instance leaks if not closed.
- Multiple instances: possible, but `getPglite()` exposes only the last-opened
  PGlite and the ambient Kysely is a single slot.
- Test isolation: `setupTestDb` closes the ambient DB and configures a fresh
  in-memory PGlite per test file (`src/tests/helpers.ts:37-58`); tests must run
  sequentially per process.

## Verified defects

| ID   | Defect                                                                    |
| ---- | ------------------------------------------------------------------------- |
| D-04 | Pool options dropped when `url` is set; `connectionTimeout` never mapped. |
| D-10 | Ambient global DB and PGlite; not multi-app safe.                         |
| D-11 | `configureDatabase` leaks the previous instance.                          |
| D-39 | Injected client is closed by `destroy()`; discard semantics ignored.      |

## Verdict

The Kysely-owned connection provider is used correctly; Kwiva's ambient lifecycle
is the weak part. **Refactor** to an app-owned database handle with explicit
close. Score: **4/10** connections, **4/10** connection management.
