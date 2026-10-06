// @kwiva/data — migrations domain: defineMigration + runner + drift.
export { defineMigration } from "./define-migration";
export type {
  Migration,
  MigrationSchema,
  TableBuilder,
  ColumnBuilder,
} from "./define-migration";
export {
  migrate,
  migrateStatus,
  migrateDown,
  migrateGenerate,
  generatableModels,
} from "./migrate";
export type { DdlOp, LiveColumn, LiveCheck, LiveIndex } from "./migrate";
export { columnType, columnsFromIR, enumCheck } from "./ddl";
export type { ColumnSpec, TableSpec, TableColumnBuilder } from "./ddl";
