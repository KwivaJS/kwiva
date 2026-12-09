// @kwiva/data — migrations domain: defineMigration + runner + drift.
export { defineMigration } from "./define-migration";
export type {
  Migration,
  MigrationSchema,
  TableBuilder,
  ColumnBuilder,
} from "./define-migration";
export { migrate, migrateStatus, migrateDown } from "./runner";
export { migrateGenerate, generatableModels } from "./generate";
export type { DdlOp } from "./render";
export type { LiveColumn, LiveCheck, LiveIndex } from "./introspect";
export { columnType, columnsFromIR, enumCheck } from "./ddl";
export type { ColumnSpec, TableSpec, TableColumnBuilder } from "./ddl";
export type { ForeignKeyOptions, MorphsOptions } from "./define-migration";
export { probeCapabilities, requireCapability } from "./capability";
export type {
  CapabilityFallback,
  DriverKind,
  EngineInfo,
  MigrationCapability,
} from "./capability";
export type { MigrationOp, MigrationPhase, OpContext } from "./phases";
export { partitionPhases } from "./phases";
export {
  addIndexConcurrently,
  addNotEnforcedCheck,
  addVirtualGenerated,
  analyze,
  defaultUuidV7,
  notValidForeignKey,
  refreshMaterializedViewConcurrently,
  validateConstraint,
  vacuum,
  withoutOverlapsPrimaryKey,
} from "./ops/postgres18";

export type { CapabilityDecision } from "./capability";
export type { QueueEntry } from "./phases";
export type { AlterColumnBuilder } from "./ops/columns";
export type { IndexOptions } from "./ops/indexes";
export type { ViewOptions } from "./ops/views";
export type { PolicyOptions, PolicyCommand } from "./ops/rls";
export type { CreateExtensionOptions } from "./ops/extensions";
