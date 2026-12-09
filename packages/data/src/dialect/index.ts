// @kwiva/data — dialect domain: sealed drivers + config + db helper.
export {
  createKysely,
  configureDatabase,
  getDatabaseConfig,
  getKysely,
  closeDatabase,
  mapDbError,
} from "./kysely";
export { PostgresIntrospector } from "./kysely";
export type {
  KyselyInstance,
  SchemaModule,
  CreateTableBuilder,
  ColumnDefinitionBuilder,
  SelectQueryBuilder,
  InsertQueryBuilder,
  UpdateQueryBuilder,
  DeleteQueryBuilder,
  Transaction,
} from "./kysely";
export { createPgliteDb, createPgliteDialect } from "./pglite";
export type { PgliteOptions } from "./pglite";
export { createBunSqlDialect } from "./bun-sql";
export type { BunSqlDialectConfig } from "./bun-sql";
export { getDb, transaction, upsert, db } from "../runtime";
export type {
  DatabaseConfig,
  TenancyConfig,
  TenancyMode,
  PoolConfig,
  PgliteExtension,
  EnumStorage,
} from "./config";
