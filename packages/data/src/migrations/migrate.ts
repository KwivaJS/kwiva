// Migration runner + drift — apply/status/rollback, IR-diff generation.
//
// `migrateGenerate` diffs the model IR against live introspection
// (`information_schema` + `pg_constraint` CHECK reads, since Kysely's
// introspector does not expose CHECK) and renders a `defineMigration` file.
// Enum evolution rewrites the CHECK transactionally (no `ALTER TYPE`).

import type { KyselyInstance } from "../dialect/kysely";

import { getDb } from "../dialect/db";
import { mapDbError, sql } from "../dialect/kysely";
import type { BoundModel } from "../model/define-model";
import { boundOf } from "../model/define-model";
import { tableName } from "../query/naming";
import { applyColumn, columnsFromIR, enumCheck, type ColumnSpec } from "./ddl";
import type {
  Migration,
  MigrationSchema,
  TableBuilder,
} from "./define-migration";
import { makeTableBuilder, type TableSpec } from "./ddl";

const MIGRATIONS_TABLE = "kwiva_migrations";

type AnyDb = KyselyInstance<Record<string, Record<string, unknown>>>;

function dbOrAmbient(db?: AnyDb): AnyDb {
  return (db ?? getDb()) as AnyDb;
}

async function ensureMigrationsTable(db: AnyDb): Promise<void> {
  await db.schema
    .createTable(MIGRATIONS_TABLE)
    .ifNotExists()
    .addColumn("name", "text", (c) => c.primaryKey())
    .addColumn("batch", "integer", (c) => c.notNull())
    .addColumn("applied_at", "timestamptz", (c) =>
      c.notNull().defaultTo(sql`now()`)
    )
    .execute();
}

/** Resolve DSL `enum()` values to CHECK definitions (needs the table name). */
function materializeEnums(table: string, spec: TableSpec): void {
  for (const col of spec.columns) {
    if (col.enumValues !== undefined && col.check === undefined) {
      col.check = enumCheck(table, col.name, col.enumValues).definition;
    }
  }
}

function escapeLiteral(text: string): string {
  return `'${text.replace(/'/g, "''")}'`;
}

/** Emit `COMMENT ON COLUMN` for commented specs (Postgres). */
async function applyComments(
  db: AnyDb,
  table: string,
  spec: TableSpec
): Promise<void> {
  for (const col of spec.columns) {
    if (col.comment === undefined) continue;
    await sql`comment on column ${sql.table(table)}.${sql.ref(col.name)} is ${sql.raw(
      escapeLiteral(col.comment)
    )}`.execute(db);
  }
}

/** Build a `MigrationSchema` that queues ops against `schema`. */
function makeSchema(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  schema: any,
  db: AnyDb
): { api: MigrationSchema; drain: () => Promise<void> } {
  const queue: Array<() => Promise<unknown>> = [];
  const api: MigrationSchema = {
    createTable: (name, build) => {
      queue.push(async () => {
        const spec: TableSpec = { columns: [] };
        build(makeTableBuilder(spec) as unknown as TableBuilder);
        materializeEnums(name, spec);
        let q = schema.createTable(name);
        for (const col of spec.columns) q = applyColumn(q, col);
        await q.execute();
        await applyComments(db, name, spec);
      });
    },
    addColumn: (table, build) => {
      queue.push(async () => {
        const spec: TableSpec = { columns: [] };
        build(makeTableBuilder(spec) as unknown as TableBuilder);
        materializeEnums(table, spec);
        let alter = schema.alterTable(table);
        for (const col of spec.columns) {
          alter = alter.addColumn(
            col.name,
            col.type as never,
            ((b: never) => {
              // eslint-disable-next-line @typescript-eslint/no-explicit-any
              let c = b as any;
              if (col.primary === true) c = c.primaryKey();
              if (col.nullable !== true) c = c.notNull();
              if (col.unique === true) c = c.unique();
              if (col.default !== undefined) c = c.defaultTo(col.default);
              if (col.references !== undefined)
                c = c.references(
                  `${col.references.table}.${col.references.column ?? "id"}`
                );
              if (col.check !== undefined) c = c.check(sql.raw(col.check));
              return c;
            }) as never
          ) as typeof alter;
        }
        await alter.execute();
        await applyComments(db, table, spec);
      });
    },
    dropTable: (name) => {
      queue.push(async () => {
        await schema.dropTable(name).execute();
      });
    },
    addIndex: (table, columns, unique = false) => {
      queue.push(async () => {
        const indexName = `${table}_${columns.join("_")}_${unique ? "uniq" : "idx"}`;
        let q = schema.createIndex(indexName);
        q = unique ? q.unique() : q;
        await q.on(table).columns(columns).execute();
      });
    },
    dropColumn: (table, column) => {
      queue.push(async () => {
        await schema.alterTable(table).dropColumn(column).execute();
      });
    },
    addComment: (table, comment) => {
      queue.push(async () => {
        await sql`comment on table ${sql.table(table)} is ${sql.raw(escapeLiteral(comment))}`.execute(
          db
        );
      });
    },
  };
  return {
    api,
    drain: async () => {
      for (const op of queue) await op();
    },
  };
}

/** Apply pending migrations in name order (single transaction per file). */
export async function migrate(
  migrations: Migration[],
  db?: AnyDb
): Promise<void> {
  const database = dbOrAmbient(db);
  try {
    await ensureMigrationsTable(database);
    const applied = new Set(
      (
        (await database
          .selectFrom(MIGRATIONS_TABLE)
          .select("name")
          .execute()) as Array<{ name: string }>
      ).map((r) => r.name)
    );
    const pending = [...migrations]
      .sort((a, b) => (a.name < b.name ? -1 : 1))
      .filter((m) => !applied.has(m.name));
    if (pending.length === 0) return;
    const batchRows = (await database
      .selectFrom(MIGRATIONS_TABLE)
      .select((eb) => eb.fn.max("batch").as("maxBatch"))
      .execute()) as Array<{ maxBatch: number | null }>;
    const batch = (batchRows[0]?.maxBatch ?? 0) + 1;
    for (const migration of pending) {
      await database.transaction().execute(async (trx) => {
        const { api, drain } = makeSchema(trx.schema, trx as AnyDb);
        await migration.up(api);
        await drain();
        await trx
          .insertInto(MIGRATIONS_TABLE)
          .values({ name: migration.name, batch })
          .execute();
      });
    }
  } catch (error) {
    throw mapDbError(error);
  }
}

/** List applied + pending migration names. */
export async function migrateStatus(
  migrations: Migration[],
  db?: AnyDb
): Promise<{ applied: string[]; pending: string[] }> {
  const database = dbOrAmbient(db);
  try {
    await ensureMigrationsTable(database);
    const applied = (
      (await database
        .selectFrom(MIGRATIONS_TABLE)
        .select("name")
        .orderBy("name")
        .execute()) as Array<{ name: string }>
    ).map((r) => r.name);
    const appliedSet = new Set(applied);
    const pending = [...migrations]
      .map((m) => m.name)
      .filter((name) => !appliedSet.has(name))
      .sort();
    return { applied, pending };
  } catch (error) {
    throw mapDbError(error);
  }
}

/** Roll back the most recent batch (migrations without `down` throw). */
export async function migrateDown(
  migrations: Migration[],
  db?: AnyDb
): Promise<void> {
  const database = dbOrAmbient(db);
  try {
    await ensureMigrationsTable(database);
    const rows = (await database
      .selectFrom(MIGRATIONS_TABLE)
      .select(["name", "batch"])
      .orderBy("batch", "desc")
      .execute()) as Array<{ name: string; batch: number }>;
    if (rows.length === 0) return;
    const lastBatch = rows[0]?.batch;
    const names = new Set(
      rows.filter((r) => r.batch === lastBatch).map((r) => r.name)
    );
    const byName = new Map(migrations.map((m) => [m.name, m]));
    const targets = [...names]
      .map((name) => byName.get(name))
      .filter((m) => m !== undefined)
      .sort((a, b) => (a.name < b.name ? -1 : 1))
      .reverse();
    for (const migration of targets) {
      if (migration.down === undefined)
        throw new Error(
          `migration "${migration.name}" has no down() for rollback`
        );
      await database.transaction().execute(async (trx) => {
        const { api, drain } = makeSchema(trx.schema, trx as AnyDb);
        await migration.down?.(api);
        await drain();
        await trx
          .deleteFrom(MIGRATIONS_TABLE)
          .where("name", "=", migration.name)
          .execute();
      });
    }
  } catch (error) {
    if (error instanceof Error && error.message.includes("has no down()"))
      throw error;
    throw mapDbError(error);
  }
}

// ---------------------------------------------------------------------------
// Introspection + drift
// ---------------------------------------------------------------------------

export interface LiveColumn {
  table: string;
  column: string;
  type: string;
  nullable: boolean;
  hasDefault: boolean;
}

export interface LiveCheck {
  table: string;
  name: string;
  definition: string;
}

export interface LiveIndex {
  table: string;
  name: string;
  unique: boolean;
  columns: string[];
}

async function introspect(db: AnyDb): Promise<{
  columns: LiveColumn[];
  checks: LiveCheck[];
  indexes: LiveIndex[];
}> {
  const columns = (await sql`
    SELECT table_name AS "table", column_name AS "column", data_type AS "type",
           (is_nullable = 'YES') AS "nullable",
           (column_default IS NOT NULL) AS "hasDefault"
    FROM information_schema.columns
    WHERE table_schema = 'public'
  `.execute(db)) as unknown as { rows: LiveColumn[] };
  const checks = (await sql`
    SELECT conrelid::regclass::text AS "table", conname AS "name",
           pg_get_constraintdef(oid) AS "definition"
    FROM pg_constraint
    WHERE contype = 'c' AND connamespace = 'public'::regnamespace
  `.execute(db)) as unknown as { rows: LiveCheck[] };
  const indexes = (await sql`
    SELECT tablename AS "table", indexname AS "name", indexdef AS "definition"
    FROM pg_indexes
    WHERE schemaname = 'public'
  `.execute(db)) as unknown as {
    rows: Array<{ table: string; name: string; definition: string }>;
  };
  return {
    columns: columns.rows,
    checks: checks.rows,
    indexes: indexes.rows.map((i) => ({
      table: i.table,
      name: i.name,
      unique: i.definition.startsWith("CREATE UNIQUE"),
      columns: parseIndexColumns(i.definition),
    })),
  };
}

function parseIndexColumns(definition: string): string[] {
  const match = /\(([^)]+)\)/.exec(definition);
  if (match?.[1] === undefined) return [];
  return match[1].split(",").map((c) => c.trim().replace(/^"|"$/g, ""));
}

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
  | { kind: "rewriteCheck"; table: string; column: string; values: string[] };

/**
 * Diff registered models against the live schema. Returns operations +
 * a `defineMigration` file source (file writing is the CLI's job at M8).
 * Extra live objects are reported, never dropped.
 */
export async function migrateGenerate(
  models: Array<{ ir: BoundModel["ir"]; table: string; name: string }>,
  db?: AnyDb
): Promise<{ operations: DdlOp[]; source: string; extra: string[] }> {
  const database = dbOrAmbient(db);
  const live = await introspect(database);
  const operations: DdlOp[] = [];
  const extra: string[] = [];
  const liveTables = new Set(live.columns.map((c) => c.table));

  for (const model of models) {
    const table = model.table;
    if (!liveTables.has(table)) {
      operations.push({ kind: "createTable", table, model: model.name });
      continue;
    }
    const liveCols = new Map(
      live.columns.filter((c) => c.table === table).map((c) => [c.column, c])
    );
    for (const spec of columnsFromIR(model.ir)) {
      if (!liveCols.has(spec.name))
        operations.push({ kind: "addColumn", table, column: spec });
    }
    // Indexes: IR-declared + single-column unique/indexed flags.
    const wanted = new Map<string, { columns: string[]; unique: boolean }>();
    for (const index of model.ir.indexes) {
      const name = `${table}_${index.columns.join("_")}_${index.unique ? "uniq" : "idx"}`;
      wanted.set(name, { columns: index.columns, unique: index.unique });
    }
    for (const field of Object.values(model.ir.fields)) {
      if (field.unique && !field.primaryKey) {
        const name = `${table}_${field.column}_uniq`;
        if (!wanted.has(name))
          wanted.set(name, { columns: [field.column], unique: true });
      } else if (field.indexed && !field.primaryKey) {
        const name = `${table}_${field.column}_idx`;
        if (!wanted.has(name))
          wanted.set(name, { columns: [field.column], unique: false });
      }
    }
    const liveIndexNames = new Set(
      live.indexes.filter((i) => i.table === table).map((i) => i.name)
    );
    for (const [name, index] of wanted) {
      if (!liveIndexNames.has(name))
        operations.push({
          kind: "addIndex",
          table,
          columns: index.columns,
          unique: index.unique,
          name,
        });
    }
    // Enum CHECK drift: compare live definition against expected values.
    for (const field of Object.values(model.ir.fields)) {
      if (field.kind !== "enum" || field.enumValues === undefined) continue;
      const expected = enumCheck(table, field.column, field.enumValues);
      const liveCheck = live.checks.find(
        (c) => c.table === table && c.name === expected.name
      );
      if (liveCheck === undefined) {
        operations.push({
          kind: "rewriteCheck",
          table,
          column: field.column,
          values: field.enumValues,
        });
      } else if (!checkMatches(liveCheck.definition, field.enumValues)) {
        operations.push({
          kind: "rewriteCheck",
          table,
          column: field.column,
          values: field.enumValues,
        });
      }
    }
  }

  // Extra live tables (not in any model) are reported, never dropped.
  const knownTables = new Set(models.map((m) => m.table));
  for (const table of liveTables) {
    if (!knownTables.has(table) && table !== MIGRATIONS_TABLE)
      extra.push(`table "${table}" has no model`);
  }

  return { operations, source: renderMigration(operations, models), extra };
}

function checkMatches(definition: string, values: string[]): boolean {
  return values.every((v) => definition.includes(`'${v}'`));
}

function renderMigration(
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
    } else {
      lines.push(
        `  // TODO: rewrite CHECK on '${op.table}.${op.column}' for values [${op.values.map((v) => `'${v}'`).join(", ")}]`
      );
    }
  }
  lines.push("})");
  return lines.join("\n");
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

/** Bound models for generation (registered models with tables). */
export function generatableModels(
  models: object[]
): Array<{ ir: BoundModel["ir"]; table: string; name: string }> {
  const out: Array<{ ir: BoundModel["ir"]; table: string; name: string }> = [];
  for (const model of models) {
    const bound = boundOf(model);
    if (bound?.table !== undefined && bound?.name !== undefined) {
      out.push({ ir: bound.ir, table: bound.table, name: bound.name });
    }
  }
  return out;
}
