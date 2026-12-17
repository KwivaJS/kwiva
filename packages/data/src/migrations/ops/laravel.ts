// Model-derived + Laravel-parity migration ops (factory over the schema queue).

import { KwivaError } from "@kwivajs/core";

import { getDatabaseConfig } from "../../dialect/kysely";
import { applyColumn, columnType, enumCheck, enumTypeName } from "../ddl/apply";
import { makeTableBuilder } from "../ddl/table-builder";
import {
  fkForModel,
  indexesForModel,
  modelInfo,
  searchForModel,
  specForModel,
} from "../ddl/model-ops";
import { applySearchable } from "../searchable";
import type { ColumnSpec, TableSpec } from "../ddl/types";
import type {
  ForeignKeyOptions,
  MigrationSchema,
  SearchableOptions,
  TableBuilder,
} from "../define-migration";
import type { QueueEntry } from "../phases";
import type { OpBuildContext } from "./context";
import type { Schema } from "./sql";
import { exec, quoteIdent } from "./sql";
import { applyForeignKey, applyTableSpec } from "./table";

export type LaravelApi = Omit<
  MigrationSchema,
  | "createTable"
  | "addColumn"
  | "dropTable"
  | "addIndex"
  | "dropColumn"
  | "addComment"
  | "searchable"
>;

const push = (
  queue: QueueEntry[],
  run: (ctx: { db: OpBuildContext["db"] }) => Promise<unknown>
): void => {
  queue.push({ run });
};

/** `{ table, spec }` rebuilt per call so the model is read at apply time. */
function freshSpec(model: object): { table: string; spec: TableSpec } {
  const { table, spec } = specForModel(model);
  return {
    table,
    spec: {
      columns: spec.columns.map((column) => ({ ...column })),
      ...(spec.foreignKeys ? { foreignKeys: [...spec.foreignKeys] } : {}),
      ...(spec.indexes ? { indexes: [...spec.indexes] } : {}),
    },
  };
}

function pushAddColumnForModel(
  ctx: OpBuildContext,
  model: object,
  name: string,
  build?: (t: TableBuilder) => void
): void {
  const { queue, schema } = ctx;
  push(queue, async () => {
    const info = modelInfo(model);
    const field =
      info.ir.fields[name] ??
      Object.values(info.ir.fields).find(
        (f) => f.column === name || f.name === name
      );
    if (field === undefined && build === undefined) {
      throw new KwivaError(
        "MIGRATION",
        `model "${info.name}" has no field "${name}"`
      );
    }
    const spec: TableSpec = { columns: [] };
    if (build !== undefined) build(makeTableBuilder(spec));
    else if (field !== undefined)
      spec.columns.push(columnFromField(info.table, field));
    let alter = schema.alterTable(info.table);
    for (const col of spec.columns) alter = applyColumn(alter, col);
    await alter.execute();
  });
}

function columnFromField(
  table: string,
  field: NonNullable<ReturnType<typeof modelInfo>["ir"]["fields"][string]>
): ColumnSpec {
  return {
    name: field.column,
    type: columnType(field.kind, field.dimensions),
    nullable: field.nullable,
    ...(field.hasDefault === true ? { default: field.default } : {}),
    ...(field.kind === "enum" && field.enumValues !== undefined
      ? { check: enumCheck(table, field.column, field.enumValues).definition }
      : {}),
  };
}

function nativeEnums(): boolean {
  return getDatabaseConfig()?.enums === "native";
}

function modelApi(ctx: OpBuildContext): Partial<LaravelApi> {
  const { schema, db, queue, engine } = ctx;
  return {
    createTableForModel(model, build) {
      push(queue, async () => {
        const { table, spec } = freshSpec(model);
        build?.(makeTableBuilder(spec));
        await applyTableSpec(schema, db, table, spec, engine);
      });
    },
    addColumnForModel(model, name, build) {
      pushAddColumnForModel(ctx, model, name, build);
    },
    addColumnsForModel(model, build) {
      push(queue, async () => {
        const { table, spec } = freshSpec(model);
        const extra: TableSpec = { columns: [] };
        build?.(makeTableBuilder(extra));
        let alter = schema.alterTable(table);
        for (const col of [...spec.columns, ...extra.columns]) {
          alter = applyColumn(alter, col);
        }
        await alter.execute();
      });
    },
    dropTableIfExists(name) {
      push(queue, () => schema.dropTable(name).ifExists().execute());
    },
    dropTableForModel(model) {
      push(queue, () => schema.dropTable(modelInfo(model).table).execute());
    },
    addIndexForModel(model, columns, unique = false) {
      push(queue, async () => {
        const info = modelInfo(model);
        for (const index of indexesForModel(model, columns, unique)) {
          let q = schema
            .createIndex(index.name)
            .on(info.table)
            .columns(index.columns);
          if (index.unique) q = q.unique();
          await q.execute();
        }
      });
    },
    dropIndex(table, name) {
      void table; // Postgres DROP INDEX takes no table clause.
      push(queue, () => schema.dropIndex(name).ifExists().execute());
    },
  };
}

function foreignKeyApi(ctx: OpBuildContext): Partial<LaravelApi> {
  const { schema, db, queue } = ctx;
  return {
    addForeignKey(table, columns, refTable, refColumns, options) {
      push(queue, () =>
        applyForeignKey(
          db,
          table,
          columns,
          refTable,
          refColumns ?? ["id"],
          options
        )
      );
    },
    dropForeignKey(table, columns, name) {
      push(queue, () =>
        schema
          .alterTable(table)
          .dropConstraint(name ?? `${columns.join("_")}_fk`)
          .execute()
      );
    },
    addForeignKeyForModel(model, relation, options) {
      push(queue, async () => {
        const fk = fkForModel(model, relation);
        await applyForeignKey(
          db,
          fk.table,
          [fk.column],
          fk.refTable,
          [fk.refColumn],
          {
            name: options?.name ?? fk.name,
            onDelete: options?.onDelete ?? fk.onDelete,
            ...(options?.onUpdate !== undefined
              ? { onUpdate: options.onUpdate }
              : {}),
            ...(options?.notValid === true ? { notValid: true } : {}),
          } as ForeignKeyOptions
        );
      });
    },
    dropForeignKeyForModel(model, relation) {
      push(queue, async () => {
        const fk = fkForModel(model, relation);
        await schema.alterTable(fk.table).dropConstraint(fk.name).execute();
      });
    },
  };
}

function rewriteCheckOp(
  ctx: OpBuildContext,
  table: string,
  column: string,
  values: string[]
): void {
  const name = `${table}_${column}_check`;
  const list = values.map((v) => `'${v.replace(/'/g, "''")}'`).join(", ");
  if (!nativeEnums()) {
    push(ctx.queue, async () => {
      await exec(
        ctx.db,
        `alter table ${quoteIdent(table)} drop constraint if exists ${quoteIdent(name)}`
      );
      await exec(
        ctx.db,
        `alter table ${quoteIdent(table)} add constraint ${quoteIdent(name)} check (${quoteIdent(column)} in (${list}))`
      );
    });
    return;
  }
  // Native enum: drop any legacy CHECK and additively extend the type.
  ctx.postCommit.push({
    op: `rewriteCheck("${table}", "${column}")`,
    run: async (opCtx) => {
      await exec(
        opCtx.db,
        `alter table ${quoteIdent(table)} drop constraint if exists ${quoteIdent(name)}`
      );
      const typeName = enumTypeName(table, column);
      for (const value of values) {
        await exec(
          opCtx.db,
          `alter type ${quoteIdent(typeName)} add value if not exists '${value.replace(/'/g, "''")}'`
        );
      }
    },
  });
}

function miscApi(ctx: OpBuildContext): Partial<LaravelApi> {
  const { db, queue, schema } = ctx;
  return {
    rewriteCheck(table, column, values) {
      rewriteCheckOp(ctx, table, column, values);
    },
    renameColumn(table, from, to) {
      push(queue, () =>
        schema.alterTable(table).renameColumn(from, to).execute()
      );
    },
    renameTable(from, to) {
      push(queue, () => schema.alterTable(from).renameTo(to).execute());
    },
    addSearchableForModel(model, opts?: SearchableOptions) {
      push(queue, async () => {
        const info = modelInfo(model);
        const { fields, language } = searchForModel(model);
        await applySearchable(db, info.table, fields, {
          language: opts?.language ?? language,
        } as SearchableOptions);
      });
    },
  };
}

export function makeLaravelApi(ctx: OpBuildContext): LaravelApi {
  return {
    ...modelApi(ctx),
    ...foreignKeyApi(ctx),
    ...miscApi(ctx),
  } as LaravelApi;
}
