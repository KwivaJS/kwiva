// Core migration ops — pulled out of `makeSchema` to respect the size budget.
//
// These wrap Kysely's schema builder and run inside the migration transaction.

import { type TableSpec } from "../ddl";
import { makeTableBuilder } from "../ddl";
import type { MigrationSchema } from "../define-migration";
import type { ModelSearchField } from "@kwivajs/core";
import type { SearchableOptions, TableBuilder } from "../define-migration";
import { applyAddColumn, applyTableSpec, escapeLiteral } from "./table";
import { applySearchable, dropSearchable } from "../searchable";
import { exec, quoteIdent } from "./sql";
import type { OpBuildContext } from "./context";

export type CoreApi = Pick<
  MigrationSchema,
  | "createTable"
  | "addColumn"
  | "dropTable"
  | "addIndex"
  | "dropColumn"
  | "addComment"
  | "searchable"
  | "dropSearchable"
  | "afterCommit"
>;

/** Build the core (non-Laravel, non-advanced) migration ops. */
export function makeCoreApi(ctx: OpBuildContext): CoreApi {
  const { schema, db, engine, queue, postCommit } = ctx;
  return {
    createTable: (name: string, build: (t: TableBuilder) => void) => {
      queue.push({
        run: async () => {
          const spec: TableSpec = { columns: [] };
          build(makeTableBuilder(spec));
          await applyTableSpec(schema, db, name, spec, engine);
        },
      });
    },
    addColumn: (table: string, build: (t: TableBuilder) => void) => {
      queue.push({
        run: () => applyAddColumn(schema, db, table, build, engine),
      });
    },
    dropTable: (name: string) => {
      queue.push({ run: () => schema.dropTable(name).execute() });
    },
    addIndex: (table: string, columns: string[], unique = false) => {
      queue.push({
        run: async () => {
          const indexName = `${table}_${columns.join("_")}_${unique ? "uniq" : "idx"}`;
          let query = schema.createIndex(indexName);
          query = unique ? query.unique() : query;
          await query.on(table).columns(columns).execute();
        },
      });
    },
    dropColumn: (table: string, column: string) => {
      queue.push({
        run: () => schema.alterTable(table).dropColumn(column).execute(),
      });
    },
    addComment: (table: string, comment: string) => {
      queue.push({
        run: () =>
          exec(
            db,
            `comment on table ${quoteIdent(table)} is ${escapeLiteral(comment)}`
          ),
      });
    },
    searchable: (
      table: string,
      fields: ModelSearchField[],
      opts?: SearchableOptions
    ) => {
      queue.push({ run: () => applySearchable(db, table, fields, opts) });
    },
    dropSearchable: (table: string) => {
      queue.push({ run: () => dropSearchable(db, table) });
    },
    afterCommit: (op: import("../phases").MigrationOp) => {
      postCommit.push({
        op: `afterCommit(${op.phase})`,
        ...(op.requires !== undefined ? { requires: op.requires } : {}),
        ...(op.fallback !== undefined ? { fallback: op.fallback } : {}),
        run: (opCtx) => op.up(opCtx),
      });
    },
  };
}
