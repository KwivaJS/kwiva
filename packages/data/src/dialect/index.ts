// @kwivajs/data — dialect domain: sealed drivers + config + db helper.
export {
  createDatabase,
  createKysely,
  configureDatabase,
  installDatabase,
  getDatabaseConfig,
  getDatabaseHandle,
  getKysely,
  getPglite,
  closeDatabase,
  mapDbError,
  pgErrorCode,
} from "./kysely";
export type { DatabaseHandle } from "./kysely";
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
export {
  createPgliteDb,
  createPgliteDialect,
  createPgliteDialectFor,
  createPgliteInstance,
} from "./pglite";
export type { PgliteOptions, PGlite } from "./pglite";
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
