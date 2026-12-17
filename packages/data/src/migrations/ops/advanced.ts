// Advanced migration ops — extensions, columns, indexes, views, RLS, enums.
//
// Composed into `MigrationSchema` alongside core + Laravel ops.

import type { MigrationSchema } from "../define-migration";
import type { OpBuildContext } from "./context";
import { alterColumn } from "./columns";
import { createExtension, dropExtension } from "./extensions";
import {
  addEnumValue,
  createEnum,
  removeEnumValue,
  reorderEnum,
} from "./enums";
import { createIndex } from "./indexes";
import {
  createPolicy,
  disableRowLevelSecurity,
  dropPolicy,
  enableRowLevelSecurity,
  forceRowLevelSecurity,
} from "./rls";
import { extension, vectorIndex } from "./vector";
import { createView, dropView, refreshMaterializedView } from "./views";

/** Advanced op subset layered onto `MigrationSchema`. */
export type AdvancedApi = Pick<
  MigrationSchema,
  | "createExtension"
  | "extension"
  | "dropExtension"
  | "alterColumn"
  | "createIndex"
  | "vectorIndex"
  | "createView"
  | "refreshMaterializedView"
  | "dropView"
  | "enableRowLevelSecurity"
  | "forceRowLevelSecurity"
  | "disableRowLevelSecurity"
  | "createPolicy"
  | "dropPolicy"
  | "createEnum"
  | "addEnumValue"
  | "removeEnumValue"
  | "reorderEnum"
>;

/** Build the advanced (PostgreSQL-specific) migration ops. */
export function makeAdvancedApi(ctx: OpBuildContext): AdvancedApi {
  return {
    createExtension: (name, options) => createExtension(ctx, name, options),
    extension: (name, options) => extension(ctx, name, options),
    dropExtension: (name, options) => dropExtension(ctx, name, options),
    alterColumn: (table, column, build) =>
      alterColumn(ctx, table, column, build),
    createIndex: (table, columns, options) =>
      createIndex(ctx, table, columns, options),
    vectorIndex: (table, column, options) =>
      vectorIndex(ctx, table, column, options),
    createView: (name, query, options) => createView(ctx, name, query, options),
    refreshMaterializedView: (name, options) =>
      refreshMaterializedView(ctx, name, options),
    dropView: (name, options) => dropView(ctx, name, options),
    enableRowLevelSecurity: (table) => enableRowLevelSecurity(ctx, table),
    forceRowLevelSecurity: (table) => forceRowLevelSecurity(ctx, table),
    disableRowLevelSecurity: (table) => disableRowLevelSecurity(ctx, table),
    createPolicy: (table, name, options) =>
      createPolicy(ctx, table, name, options),
    dropPolicy: (table, name, options) => dropPolicy(ctx, table, name, options),
    createEnum: (name, values) => createEnum(ctx, name, values),
    addEnumValue: (name, value, options) =>
      addEnumValue(ctx, name, value, options),
    removeEnumValue: (name, value) => removeEnumValue(ctx, name, value),
    reorderEnum: (name) => reorderEnum(ctx, name),
  };
}
