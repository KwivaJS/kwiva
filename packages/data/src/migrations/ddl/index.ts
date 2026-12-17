// @kwivajs/data — migrations DDL domain: specs, table builder, IR→DDL apply.
export type { ColumnSpec, TableColumnBuilder, TableSpec } from "./types";
export { makeTableBuilder } from "./table-builder";
export { applyColumn, columnType, columnsFromIR, enumCheck } from "./apply";
export type { SchemaModule } from "./apply";
