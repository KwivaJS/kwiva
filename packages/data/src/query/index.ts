// @kwivajs/data — query domain: fluent builder, compiler, hydration, instances.
export { QueryBuilder, SubQuery } from "./builder";
export type {
  FieldRefArg,
  RelRefArg,
  FieldNameMap,
  NearestOptions,
  SelectDistanceOptions,
} from "./builder";
export {
  compileSelect,
  compileWriteBase,
  emptyState,
  executeMapped,
  resolveBinding,
  runSelect,
  setQueryListener,
} from "./compiler";
export type {
  Operator,
  OrderSpec,
  QueryState,
  ResolvedBinding,
  SelectSpec,
  SubSelect,
  WhereNode,
  JoinSpec,
  DistanceSelect,
  NearestState,
  VectorMetric,
} from "./compiler";
export {
  hydrateRow,
  kindsByColumn,
  normalizeValue,
  parseVector,
} from "./hydrate";
export {
  createInstance,
  filterInput,
  resolveFieldRef,
  stampDefaults,
} from "../model/instance";
export type { InstanceApi } from "../model/instance";
export { createRepository } from "./repository";
export type { FindOptions, Repository } from "./repository";
export {
  columnName,
  fkColumn,
  indexName,
  pivotTable,
  tableColumns,
  tableName,
} from "./naming";
export type { ColumnMaps } from "./naming";
