// Drift rendering — DDL operations → `defineMigration` file source.
//
// Emits model-derived ops (`createTableForModel`, `addColumnForModel`,
// `rewriteCheck`, `searchable`). A generated migration is a snapshot: it is
// immutable once applied and reads model IR at apply time, so apply it before
// changing the model, or pin it to explicit ops by hand.

import type { ModelSearchField } from "@kwiva/core";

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

export interface GeneratedModelRef {
  ir: BoundModel["ir"];
  table: string;
  name: string;
}

export function renderMigration(
  operations: DdlOp[],
  models: GeneratedModelRef[]
): string {
  const byTable = new Map(models.map((m) => [m.table, m]));
  const lines: string[] = [
    "// Generated migration — model-derived ops resolve model IR at apply time.",
    "// This file is immutable once applied; do not rely on later model edits.",
    "export default defineMigration('auto_generated', (db) => {",
  ];
  for (const op of operations) lines.push(renderOp(op, byTable));
  lines.push("})");
  return lines.join("\n");
}

function renderOp(op: DdlOp, byTable: Map<string, GeneratedModelRef>): string {
  if (op.kind === "createTable") return `  db.createTableForModel(${op.model})`;
  const model = byTable.get(op.table);
  if (op.kind === "addColumn") {
    return model !== undefined
      ? `  db.addColumnForModel(${model.name}, '${op.column.name}')`
      : `  db.addColumn('${op.table}', (t) => ${renderColumnCall(op.column)})`;
  }
  if (op.kind === "addIndex") {
    const cols = `[${op.columns.map((c) => `'${c}'`).join(", ")}]`;
    return `  db.addIndex('${op.table}', ${cols}${op.unique ? ", true" : ""})`;
  }
  if (op.kind === "searchable") return renderSearchable(op);
  const values = `[${op.values.map((v) => `'${v}'`).join(", ")}]`;
  return `  db.rewriteCheck('${op.table}', '${op.column}', ${values})`;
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
  const chains: string[] = [];
  if (spec.primary === true) chains.push(".primary()");
  if (spec.nullable === true) chains.push(".nullable()");
  if (spec.unique === true) chains.push(".unique()");
  if (spec.default !== undefined)
    chains.push(`.default(${JSON.stringify(spec.default)})`);
  if (spec.references !== undefined)
    chains.push(`.references('${spec.references.table}')`);
  return `t.addColumn('${spec.name}', (c) => c.${tsMethod(spec.type)}()${chains.join("")})`;
}

function tsMethod(type: string): string {
  switch (type) {
    case "uuid":
      return "uuid";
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
