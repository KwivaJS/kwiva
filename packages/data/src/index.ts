// @kwivajs/data — Kysely + PGLite + Bun.SQL behind the model DSL (ADR-0010).
// Engines (kysely, PGLite, Bun SQL) are sealed in `dialect/` (ADR-0009).

export { defineModel } from "./model/define-model";
export type {
  Model,
  ModelCore,
  BoundModel,
  InputOf,
  RowOf,
  RelationNames,
  SystemFields,
  SystemKeys,
  ScopeFn,
  ScopeMapOf,
  ModelOptionsInput,
  ModelFields,
  ModelRow,
  ModelInput,
  InstanceRow,
} from "./model/define-model";
export { boundOf } from "./model/define-model";
export { clearModelEventHandlers, onModelEvent } from "./model/hooks";
export type {
  HookContext,
  HookHandler,
  HooksMap,
  ModelEvent,
  ModelEventMeta,
  ModelEventHandler,
} from "./model/hooks";
export {
  resolveModel,
  registeredModels,
  resetRegistry,
} from "./model/register";
export { QueryBuilder, SubQuery } from "./query/builder";
export type { FieldRefArg, RelRefArg } from "./query/builder";
export type { PaginatedResult } from "./query/actions/read";
export { createRepository } from "./query/repository";
export type { Repository } from "./query/repository";
export { restRoutes, restBasePath } from "./rest";
export type {
  RestRouteSpec,
  RestRequest,
  RestResponse,
  RestMethod,
  RestAction,
} from "./rest";
export { defineMigration } from "./migrations/define-migration";
export type { Migration } from "./migrations/define-migration";
export { migrate, migrateStatus, migrateDown } from "./migrations/runner";
export type {
  MigrationSchema,
  TableBuilder,
  ColumnBuilder,
} from "./migrations/define-migration";
export type {
  ForeignKeyOptions,
  MorphsOptions,
} from "./migrations/define-migration";
export { probeCapabilities, requireCapability } from "./migrations/capability";
export type {
  CapabilityFallback,
  DriverKind,
  EngineInfo,
  MigrationCapability,
} from "./migrations/capability";
export type {
  MigrationOp,
  MigrationPhase,
  OpContext,
} from "./migrations/phases";
export { partitionPhases } from "./migrations/phases";
export { migrateGenerate } from "./migrations/generate";
export { defineSeeder, seed } from "./seeders/define-seeder";
export {
  probeSearch,
  reindexSearch,
  searchCapability,
} from "./migrations/searchable";
export { defineFactory } from "./factories/define-factory";
export { validateSearchConfig, searchAcross } from "./search";
export type {
  SearchConfig,
  SearchConfigSection,
  SearchHit,
  SearchAcrossOptions,
  SearchModelOptions,
} from "./search";
export { db, getDb, transaction, upsert } from "./runtime";
export type { TransactionBackoff, TransactionOptions } from "./runtime";
export {
  createEventInboxStore,
  createEventOutboxStore,
  ensureEventOutboxTables,
} from "./async";
export type { EventOutboxStoreOptions } from "./async";
export {
  createDatabase,
  installDatabase,
  configureDatabase,
  closeDatabase,
  getDatabaseConfig,
  getDatabaseHandle,
  getKysely,
  getPglite,
} from "./dialect/kysely";
export type { DatabaseHandle } from "./dialect/kysely";
export type {
  DatabaseConfig,
  TenancyConfig,
  PgliteExtension,
  EnumStorage,
} from "./dialect/config";
export type { KyselyInstance } from "./dialect/kysely";
