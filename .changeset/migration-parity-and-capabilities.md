---
"@kwiva/core": minor
"@kwiva/data": minor
---

Migration DSL parity + PostgreSQL capability model. Laravel-shaped column
conveniences (`foreignIdFor(...).constrained()`, delete actions, `morphs()`,
`uuidV7()`), model-derived ops (`createTableForModel`, `addColumnForModel`,
`addColumnsForModel`, `addForeignKeyForModel`, `dropForeignKeyForModel`,
`addIndexForModel`, `addSearchableForModel`, `dropTableForModel`), explicit
PostgreSQL rejections (`after()`/`first()`/`unsigned()`), a
`MigrationCapability` model (`minMajor`, `extensions`, `unsupportedBy`,
`fallback`) with `probeCapabilities` / `requireCapability` on `server_version`,
`pg_available_extensions` and driver kind, first-class `MigrationOp`
(`phase`, `requires`, `up`, `down`) with `afterCommit` post-commit draining,
and PostgreSQL 18 ops (`defaultUuidV7`, `addVirtualGenerated`,
`addNotEnforcedCheck`, `withoutOverlapsPrimaryKey`, `notValidForeignKey`,
`validateConstraint`, `addIndexConcurrently`, `analyze`, `vacuum`,
`refreshMaterializedViewConcurrently`). New error codes `MIGRATION` +
`CAPABILITY`. Generated migrations emit model-derived ops (no TODOs); a
generated migration is immutable once applied.
