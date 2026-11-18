// Drift rendering — DDL operations → `defineMigration` file source.
//
// `renderMigration` emits only the parts the DSL can express today; columns
// and CHECK rewrites without DSL support are emitted as TODO comments.

import type { ModelSearchField } from "@kwiva/core";

import { columnsFromIR } from "./ddl";
import type { ColumnSpec } from "./ddl";
import type { BoundModel } from "../model/types";

export type DdlOp =
  | { kind: "createTable"; table: string; model: string }
  | { kind: "addColumn"; table: string; column: ColumnSpec }
  | {
      kind: "addIndex";
      table: string;
      columns: string[];
      unique: boolean;
      name: string;
    }
  | { kind: "rewriteCheck"; table: string; column: string; values: string[] }
  | {
      kind: "searchable";
      table: string;
      fields: ModelSearchField[];
      language?: string;
    };

export function checkMatches(definition: string, values: string[]): boolean {
  return values.every((v) => definition.includes(`'${v}'`));
}

export function renderMigration(
  operations: DdlOp[],
  models: Array<{ ir: BoundModel["ir"]; table: string; name: string }>
): string {
  const byModel = new Map(models.map((m) => [m.name, m]));
  const lines: string[] = [
    "export default defineMigration('auto_generated', (db) => {",
  ];
  for (const op of operations) {
    if (op.kind === "createTable") {
      const model = byModel.get(op.model);
      lines.push(`  db.createTable('${op.table}', (t) => {`);
      if (model !== undefined) {
        for (const spec of columnsFromIR(model.ir)) {
          lines.push(`    ${renderColumnCall(spec)}`);
        }
      }
      lines.push("  })");
    } else if (op.kind === "addColumn") {
      lines.push(
        `  // TODO: add column '${op.column.name}' to '${op.table}' (no addColumn DSL yet — extend by hand)`
      );
    } else if (op.kind === "addIndex") {
      lines.push(
        `  db.addIndex('${op.table}', [${op.columns.map((c) => `'${c}'`).join(", ")}]${op.unique ? ", true" : ""})`
      );
    } else if (op.kind === "searchable") {
      lines.push(renderSearchable(op));
    } else {
      lines.push(
        `  // TODO: rewrite CHECK on '${op.table}.${op.column}' for values [${op.values.map((v) => `'${v}'`).join(", ")}]`
      );
    }
  }
  lines.push("})");
  return lines.join("\n");
}

function renderSearchable(op: Extract<DdlOp, { kind: "searchable" }>): string {
  const fields = op.fields
    .map(
      (f) =>
        `{ field: '${f.field}'${f.weight !== undefined ? `, weight: '${f.weight}'` : ""} }`
    )
    .join(", ");
  const opts =
    op.language !== undefined ? `, { language: '${op.language}' }` : "";
  return `  db.searchable('${op.table}', [${fields}]${opts})`;
}

function renderColumnCall(spec: ColumnSpec): string {
  if (spec.type === "uuid" && spec.primary === true) {
    return "t.id()";
  }
  const typeCall =
    spec.enumValues !== undefined
      ? `c.enum(${spec.enumValues.map((v) => `'${v}'`).join(", ")})`
      : `c.${tsMethod(spec.type)}()`;
  const chains: string[] = [];
  if (spec.primary === true) chains.push(".primary()");
  if (spec.nullable === true) chains.push(".nullable()");
  if (spec.unique === true) chains.push(".unique()");
  if (spec.default !== undefined)
    chains.push(`.default(${JSON.stringify(spec.default)})`);
  if (spec.references !== undefined)
    chains.push(`.references('${spec.references.table}')`);
  if (spec.comment !== undefined)
    chains.push(`.comment(${JSON.stringify(spec.comment)})`);
  return `t.addColumn('${spec.name}', (c) => ${typeCall}${chains.join("")})`;
}

function tsMethod(type: string): string {
  switch (type) {
    case "uuid":
      return "uuid";
    case "text":
      return "string";
    case "integer":
      return "integer";
    case "bigint":
      return "bigint";
    case "double precision":
      return "float";
    case "boolean":
      return "boolean";
    case "date":
      return "date";
    case "time":
      return "time";
    case "timestamptz":
      return "timestamp";
    case "jsonb":
      return "json";
    default:
      return "string";
  }
}
