---
"@kwiva/data": minor
---

PostgreSQL 18 advanced migration surface. Added `createExtension`/`dropExtension`,
`citext()`, `vector(n)`, identity columns, `alterColumn`, `createIndex` with
gin/brin/gist/hnsw + partial + covering + `CONCURRENTLY`, `createView`/
`createMaterializedView`/`refreshMaterializedView`/`dropView`, row-level
security (`enableRowLevelSecurity`, `forceRowLevelSecurity`, `createPolicy`,
`dropPolicy`, `disableRowLevelSecurity`), native enums (`createEnum`,
`addEnumValue`, additive-only; `removeEnumValue`/`reorderEnum` rejected),
`notValid` foreign keys, and `IndexSpec` applied by `createTableForModel`.
Capability checks now run before emitting SQL: `requireCapability` returns
`run`/`skip`/`fallback`, queued ops are gated, `fallback` (e.g. plain-index)
is honoured, and post-commit op failures are named as "migration already
recorded as applied". `uuidV7()` falls back to `gen_random_uuid()` on PG < 18.
`DatabaseConfig` gains `enums: "check" | "native"` (default `check`) and
`extensions` (opt-in PGLite contrib registration: `citext`, `btree_gist`,
`pg_trgm`). `DatabaseConfig` + `PgliteExtension` + `EnumStorage` +
`getDatabaseConfig` exported.
