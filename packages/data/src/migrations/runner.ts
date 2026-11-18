// Migration runner — apply/status/rollback against the migrations table.
//
// Each migration file runs in its own transaction; the `kwiva_migrations`
// ledger records name + batch for status and rollback ordering.

import type { KyselyInstance } from "../dialect/kysely";

import { getDb } from "../runtime";
import { mapDbError, sql } from "../dialect/kysely";
import { applyColumn, enumCheck, makeTableBuilder } from "./ddl";
import type { TableSpec } from "./ddl";
import type {
  Migration,
  MigrationSchema,
  SearchableOptions,
  TableBuilder,
} from "./define-migration";
import type { ModelSearchField } from "@kwiva/core";
import { applySearchable } from "./searchable";

export const MIGRATIONS_TABLE = "kwiva_migrations";

export type AnyDb = KyselyInstance<Record<string, Record<string, unknown>>>;

export function dbOrAmbient(db?: AnyDb): AnyDb {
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

/** Queue-time `addColumn` body, extracted to keep `makeSchema` within budget. */
async function applyAddColumn(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  schema: any,
  db: AnyDb,
  table: string,
  build: (t: TableBuilder) => void
): Promise<void> {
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
        await applyAddColumn(schema, db, table, build);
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
    searchable: (
      table: string,
      fields: ModelSearchField[],
      opts?: SearchableOptions
    ) => {
      queue.push(async () => {
        await applySearchable(db, table, fields, opts);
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
