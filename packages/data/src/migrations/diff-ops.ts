// Diff operation model + up/down renderers for generated migrations.
//
// `migrateGenerate` produces `DdlOp[]`; `render.ts` turns them into a
// `defineMigration` file. Each op renders an `up` line and, when possible, its
// inverse `down` line (downs are emitted in reverse order). Ops that lose data
// or cannot be reconstructed from the live schema are explicitly irreversible:
// the generated migration omits `down` and names the reason.

import type { ModelSearchField, OnDeleteAction } from "@kwivajs/core";
import { toSnakeCase } from "@kwivajs/core";

import { fkColumn } from "../query/naming";
import type { ColumnSpec } from "./ddl";
import type { BoundModel } from "../model/types";

export interface GeneratedModelRef {
  ir: BoundModel["ir"];
  table: string;
  name: string;
}

/** A single `ALTER COLUMN` change (type and/or nullability). */
export interface AlterColumnChange {
  type?: string;
  nullable?: boolean;
  /** Raw `USING` expression for a type change. */
  using?: string;
}

export interface PivotColumn {
  name: string;
  references?: { table: string; column?: string };
  onDelete?: OnDeleteAction;
}

export type DdlOp =
  | { kind: "createTable"; table: string; model: string }
  | { kind: "addColumn"; table: string; column: ColumnSpec }
  | { kind: "dropColumn"; table: string; column: string }
  | {
      kind: "alterColumn";
      table: string;
      column: string;
      change: AlterColumnChange;
      previous: AlterColumnChange;
    }
  | {
      kind: "addIndex";
      table: string;
      columns: string[];
      unique: boolean;
      name: string;
    }
  | {
      kind: "dropIndex";
      table: string;
      name: string;
      columns: string[];
      unique: boolean;
    }
  | {
      kind: "rewriteCheck";
      table: string;
      column: string;
      values: string[];
      from?: string[];
    }
  | {
      kind: "searchable";
      table: string;
      fields: ModelSearchField[];
      language?: string;
    }
  | { kind: "addSearchIndex"; table: string; name: string }
  | { kind: "dropSearchable"; table: string }
  | {
      kind: "addForeignKey";
      table: string;
      columns: string[];
      refTable: string;
      refColumns: string[];
      name: string;
      onDelete?: OnDeleteAction;
    }
  | {
      kind: "dropForeignKey";
      table: string;
      columns: string[];
      refTable: string;
      refColumns: string[];
      name: string;
      onDelete?: OnDeleteAction;
    }
  | {
      kind: "createPivot";
      table: string;
      columns: PivotColumn[];
      primary: string[];
    };

type ByTable = Map<string, GeneratedModelRef>;

const q = (value: string): string =>
  `'${value.replace(/\\/g, "\\\\").replace(/'/g, "\\'")}'`;
const list = (values: readonly string[]): string =>
  `[${values.map(q).join(", ")}]`;

function modelOf(
  byTable: ByTable,
  table: string
): GeneratedModelRef | undefined {
  return byTable.get(table);
}

/** A column that exists because of a relation, not an IR field. */
function isRelationColumn(model: GeneratedModelRef, column: string): boolean {
  return Object.values(model.ir.relations).some((relation) => {
    if (relation.type === "belongsTo")
      return (relation.foreignKey ?? fkColumn(relation.name)) === column;
    if (relation.type === "morphTo")
      return (
        column === fkColumn(relation.name) ||
        column === `${toSnakeCase(relation.name)}_type`
      );
    return false;
  });
}

/** Render the `up` lines for one operation. */
export function renderUp(op: DdlOp, byTable: ByTable): string[] {
  switch (op.kind) {
    case "createTable":
      return [`  db.createTableForModel(${op.model})`];
    case "addColumn": {
      const model = modelOf(byTable, op.table);
      const viaModel =
        model !== undefined && !isRelationColumn(model, op.column.name);
      return [
        viaModel
          ? `  db.addColumnForModel(${model.name}, ${q(op.column.name)})`
          : `  db.addColumn(${q(op.table)}, (t) => ${renderColumnCall(op.column)})`,
      ];
    }
    case "dropColumn":
      return [`  db.dropColumn(${q(op.table)}, ${q(op.column)})`];
    case "alterColumn":
      return [
        `  db.alterColumn(${q(op.table)}, ${q(op.column)}, (c) => c.${alterChain(op.change)})`,
      ];
    case "addIndex": {
      const conventional = `${op.table}_${op.columns.join("_")}_${op.unique ? "uniq" : "idx"}`;
      return [
        op.name === conventional
          ? `  db.addIndex(${q(op.table)}, ${list(op.columns)}${op.unique ? ", true" : ""})`
          : `  db.createIndex(${q(op.table)}, ${list(op.columns)}, { name: ${q(op.name)}${op.unique ? ", unique: true" : ""} })`,
      ];
    }
    case "dropIndex":
      return [`  db.dropIndex(${q(op.table)}, ${q(op.name)})`];
    case "rewriteCheck":
      return [
        `  db.rewriteCheck(${q(op.table)}, ${q(op.column)}, ${list(op.values)})`,
      ];
    case "searchable":
      return [`  ${renderSearchable(op)}`];
    case "addSearchIndex":
      return [
        `  db.createIndex(${q(op.table)}, ['search_vector'], { name: ${q(op.name)}, using: 'gin' })`,
      ];
    case "dropSearchable":
      return [`  db.dropSearchable(${q(op.table)})`];
    case "addForeignKey":
    case "dropForeignKey":
      return [renderForeignKeyOp(op)];
    case "createPivot":
      return renderPivot(op);
  }
}

/** Render the `down` lines for one operation, or undefined when irreversible. */
export function renderDown(op: DdlOp, byTable: ByTable): string[] | undefined {
  switch (op.kind) {
    case "createTable": {
      const model = modelOf(byTable, op.table);
      return [
        model !== undefined
          ? `  db.dropTableForModel(${model.name})`
          : `  db.dropTable(${q(op.table)})`,
      ];
    }
    case "addColumn":
      return [`  db.dropColumn(${q(op.table)}, ${q(op.column.name)})`];
    case "dropColumn":
      return undefined;
    case "alterColumn":
      return alterChain(op.previous) === ""
        ? undefined
        : [
            `  db.alterColumn(${q(op.table)}, ${q(op.column)}, (c) => c.${alterChain(op.previous)})`,
          ];
    case "addIndex":
      return [`  db.dropIndex(${q(op.table)}, ${q(op.name)})`];
    case "dropIndex":
      return [
        `  db.createIndex(${q(op.table)}, ${list(op.columns)}, { name: ${q(op.name)}${op.unique ? ", unique: true" : ""} })`,
      ];
    case "rewriteCheck":
      return op.from === undefined
        ? undefined
        : [
            `  db.rewriteCheck(${q(op.table)}, ${q(op.column)}, ${list(op.from)})`,
          ];
    case "searchable":
      return [`  db.dropSearchable(${q(op.table)})`];
    case "addSearchIndex":
      return [`  db.dropIndex(${q(op.table)}, ${q(op.name)})`];
    case "dropSearchable":
      return undefined;
    case "addForeignKey":
      return [
        `  db.dropForeignKey(${q(op.table)}, ${list(op.columns)}, ${q(op.name)})`,
      ];
    case "dropForeignKey":
      return [
        `  db.addForeignKey(${q(op.table)}, ${list(op.columns)}, ${q(op.refTable)}, ${list(op.refColumns)}, { name: ${q(op.name)}${op.onDelete !== undefined ? `, onDelete: ${q(op.onDelete)}` : ""} })`,
      ];
    case "createPivot":
      return [`  db.dropTable(${q(op.table)})`];
  }
}

/** Why an op cannot be rolled back, when it cannot. */
export function irreversibleReason(op: DdlOp): string | undefined {
  if (op.kind === "dropColumn")
    return `drops column "${op.table}"."${op.column}" (data loss)`;
  if (op.kind === "dropSearchable")
    return `drops the search vector on "${op.table}" (fields are not recorded in the live schema)`;
  if (op.kind === "rewriteCheck" && op.from === undefined)
    return `rewrites the enum CHECK on "${op.table}"."${op.column}" (previous values are not parseable)`;
  if (op.kind === "alterColumn" && alterChain(op.previous) === "")
    return `alters "${op.table}"."${op.column}" (previous definition is unknown)`;
  return undefined;
}

function renderForeignKeyOp(
  op: Extract<DdlOp, { kind: "addForeignKey" | "dropForeignKey" }>
): string {
  if (op.kind === "dropForeignKey")
    return `  db.dropForeignKey(${q(op.table)}, ${list(op.columns)}, ${q(op.name)})`;
  const options = `{ name: ${q(op.name)}${op.onDelete !== undefined ? `, onDelete: ${q(op.onDelete)}` : ""} }`;
  return `  db.addForeignKey(${q(op.table)}, ${list(op.columns)}, ${q(op.refTable)}, ${list(op.refColumns)}, ${options})`;
}

function renderPivot(op: Extract<DdlOp, { kind: "createPivot" }>): string[] {
  const lines = [`  db.createTable(${q(op.table)}, (t) => {`];
  for (const column of op.columns) {
    if (column.references === undefined) {
      lines.push(`    t.addColumn(${q(column.name)}, (c) => c.string())`);
      continue;
    }
    const ref = column.references;
    let line = `    t.foreignId(${q(column.name)}).constrained(${q(ref.table)}`;
    line += ref.column !== undefined ? `, ${q(ref.column)})` : ")";
    if (column.onDelete === "cascade") line += ".cascadeOnDelete()";
    else if (column.onDelete === "setNull") line += ".nullOnDelete()";
    else if (column.onDelete !== undefined)
      line += `.onDelete(${q(column.onDelete)})`;
    lines.push(`${line};`);
  }
  if (op.primary.length > 0) lines.push(`    t.primary(${list(op.primary)});`);
  lines.push("  });");
  return lines;
}

function renderSearchable(op: Extract<DdlOp, { kind: "searchable" }>): string {
  const fields = op.fields
    .map(
      (f) =>
        `{ field: ${q(f.field)}${f.weight !== undefined ? `, weight: ${q(f.weight)}` : ""} }`
    )
    .join(", ");
  const opts =
    op.language !== undefined ? `, { language: ${q(op.language)} }` : "";
  return `db.searchable(${q(op.table)}, [${fields}]${opts})`;
}

function renderColumnCall(spec: ColumnSpec): string {
  const chains: string[] = [];
  if (spec.primary === true) chains.push(".primary()");
  if (spec.nullable === true) chains.push(".nullable()");
  if (spec.unique === true) chains.push(".unique()");
  if (spec.default !== undefined)
    chains.push(`.default(${JSON.stringify(spec.default)})`);
  if (spec.references !== undefined)
    chains.push(
      `.references(${q(spec.references.table)}${spec.references.column !== undefined ? `, ${q(spec.references.column)}` : ""})`
    );
  if (spec.onDelete !== undefined)
    chains.push(`.onDelete(${q(spec.onDelete)})`);
  return `t.addColumn(${q(spec.name)}, (c) => c.${typeMethod(spec.type)}()${chains.join("")})`;
}

function typeMethod(type: string): string {
  if (type.startsWith("vector(")) {
    return `vector(${type.slice("vector(".length, -1)})`;
  }
  if (type === "vector") return "vector";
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

function alterChain(change: AlterColumnChange): string {
  const parts: string[] = [];
  if (change.type !== undefined) parts.push(alterTypeMethod(change.type));
  if (change.type !== undefined && change.using !== undefined)
    parts.push(`using(${q(change.using)})`);
  if (change.nullable === true) parts.push("nullable()");
  else if (change.nullable === false) parts.push("notNull()");
  return parts.join(".");
}

function alterTypeMethod(type: string): string {
  switch (type) {
    case "text":
      return "text()";
    case "integer":
      return "integer()";
    case "bigint":
      return "bigint()";
    case "boolean":
      return "boolean()";
    case "timestamptz":
      return "timestamp()";
    case "date":
      return "date()";
    case "time":
      return "time()";
    case "jsonb":
      return "json()";
    case "uuid":
      return "uuid()";
    default:
      return `custom(${q(type)})`;
  }
}
