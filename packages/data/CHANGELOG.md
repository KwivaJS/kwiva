# @kwiva/data

## 0.1.1

### Patch Changes

- 6404c55: afterCommit flush in transaction().
- 6404c55: Fix PGLite filesystem persistence for nested `dataDir` paths. PGLite's NodeFS creates only the leaf directory, so a configured path like `./var/pgdata` failed on first boot with `ENOENT`. The dialect now creates parent directories (recursively) before opening the database.
- Updated dependencies [1935cf5]
- Updated dependencies [1935cf5]
- Updated dependencies [1935cf5]
  - @kwiva/core@0.1.1

## 0.1.0

### Minor Changes

- 5c60662: Model DSL with built-in CRUD, auto-exposed REST endpoint specs, migrations with drift detection, seeders, and factories (Eloquent-parity query builder on Kysely/PGLite/Bun.SQL).

### Patch Changes

- Updated dependencies [eb99db8]
  - @kwiva/core@0.1.0
