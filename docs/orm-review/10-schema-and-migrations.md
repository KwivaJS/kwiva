# 10 — Schema and migrations

**Status:** Verified from source (migration runner, drift detection, DDL apply);
the full op catalogue was sampled, not read line-by-line.

## Schema builder

`migrations/define-migration.ts` defines a Laravel-shaped `MigrationSchema`
backed by `ops/*` and compiled to Kysely's schema builder:
`createTable`, `addColumn`, `dropTable`, indexes, FK add/drop, `renameColumn/Table`,
`searchable`, plus a Postgres advanced surface (`alterColumn`, `createIndex`
with CONCURRENTLY, views, RLS policies, enums, extensions, `afterCommit`).
Model-derived helpers (`createTableForModel`, `addForeignKeyForModel`,
`addColumnsForModel`, `addSearchableForModel`) read the bound IR.

No duplicate SQL compiler: ops queue work executed against `trx.schema` or raw
`sql` from `dialect/kysely.ts`.

## Migration engine

`migrations/runner.ts`:

- Ledger `kwiva_migrations(name pk, batch, applied_at)`.
- `migrate`: ensure ledger, read applied, probe capabilities, sort pending by
  name, one Kysely transaction per migration, drain queued ops, insert ledger
  row, commit, then run post-commit ops.
- `migrateStatus`: reads applied + pending (creates the ledger table).
- `migrateDown`: rolls back the last batch only; requires the migration
  objects; throws when a migration has no `down`.
- Post-commit failures throw a `MIGRATION` error stating the migration is
  already recorded as applied (`phases.ts:71-79`).

## Verified gaps

| ID   | Gap                                                                                                                                                                              |
| ---- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| D-05 | **No migration lock.** The custom runner bypasses Kysely's `PostgresAdapter.acquireMigrationLock` (`pg_advisory_lock`). Concurrent deploy workers can execute the same DDL.      |
| D-35 | `migrateStatus` writes (creates the ledger table).                                                                                                                               |
| D-36 | `migrateDown` only handles the last batch, no `steps`, no `--force` for missing files.                                                                                           |
| D-37 | Drift detection is partial: missing tables/columns/indexes/CHECKs only; not type, nullability, default, FK or dropped objects. `parseIndexColumns` is regex-based on `indexdef`. |
| D-34 | Capability driver kind inferred from the last-opened PGlite, not the probed DB.                                                                                                  |

## Atomicity and recovery

- Postgres supports transactional DDL, and each migration runs in a transaction
  together with its ledger insert: crash → full rollback. Verified by code.
- `afterCommit` ops (CONCURRENTLY, VACUUM, enum value add) run outside; a failure
  cannot roll back and is reported loudly. This is the correct compromise but
  means a partially-applied migration can exist.
- No checksum: editing an applied migration is invisible.
- No dirty flag: the ledger row and DDL are atomic, so a "dirty" state cannot
  normally persist.

## Model/schema consistency

`migrateGenerate` introspects live columns/checks/indexes and diffs against the
IR (`migrations/generate.ts`). It can create a table, add columns, add indexes,
rewrite enum checks, and add the search vector. It never drops live objects
(reported in `extra`). Model→table mapping comes from `bindName`.
`addColumnsForModel` is the migration-side drift helper.

## Production migration safety

Supported: per-file transactions, post-commit phase for non-transactional DDL,
capability gates (version/extensions/driver), `notValid` FK option, expand-style
additive helpers, CONCURRENTLY indexes.
Missing: advisory lock, checksum, batch/step rollback controls, online column
rewrites for large tables, explicit expand-and-contract helpers, and a
destructive-op guard.

## Verdict

A strong foundation with production gaps in concurrency and drift. **Optimize +
fix.** Score: **7/10** schema builder, **6/10** migrations.
