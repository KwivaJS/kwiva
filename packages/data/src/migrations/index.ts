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
