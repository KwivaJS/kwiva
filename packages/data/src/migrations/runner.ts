// Migration runner — apply/status/rollback against the migrations table.
//
// Each migration file runs in its own transaction; the `kwiva_migrations`
// ledger records name + batch for status and rollback ordering. Ops marked
// `afterCommit` run outside the transaction after it commits; a failure there
// is loud and names the migration as already applied (it cannot roll back).

import type { KyselyInstance } from "../dialect/kysely";

import { KwivaError } from "@kwiva/core";

import { getDb } from "../runtime";
import { mapDbError, sql } from "../dialect/kysely";
import type { Migration, MigrationSchema } from "./define-migration";
import { makeCoreApi } from "./ops/core";
import { makeLaravelApi } from "./ops/laravel";
import { makeAdvancedApi } from "./ops/advanced";
import type { OpBuildContext } from "./ops/context";
import { postCommitFailure, runEntry } from "./phases";
import type { OpContext, QueueEntry } from "./phases";
import { probeCapabilities } from "./capability";
import type { EngineInfo } from "./capability";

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

/** Build a `MigrationSchema` that queues ops against `schema`. */
export function makeSchema(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  schema: any,
  db: AnyDb,
  engine?: EngineInfo,
  postCommitDb?: AnyDb
): {
  api: MigrationSchema;
  drain: () => Promise<void>;
  drainAfterCommit: () => Promise<void>;
} {
  const queue: QueueEntry[] = [];
  const postCommit: QueueEntry[] = [];
  const ctx: OpBuildContext = {
    schema,
    db,
    ...(engine !== undefined ? { engine } : {}),
    queue,
    postCommit,
  };
  const api = {
    ...makeCoreApi(ctx),
    ...makeLaravelApi(ctx),
    ...makeAdvancedApi(ctx),
  } as MigrationSchema;
  const schemaCtx: OpContext = {
    db,
    ...(engine !== undefined ? { engine } : {}),
  };
  const postCtx: OpContext = {
    db: postCommitDb ?? db,
    ...(engine !== undefined ? { engine } : {}),
  };
  return {
    api,
    drain: async () => {
      for (const entry of queue) await runEntry(entry, schemaCtx);
    },
    drainAfterCommit: async () => {
      for (const entry of postCommit) await runEntry(entry, postCtx);
    },
  };
}

async function runPostCommit(
  name: string,
  drainAfterCommit: () => Promise<void>
): Promise<void> {
  try {
    await drainAfterCommit();
  } catch (error) {
    throw postCommitFailure(name, error);
  }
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
    const engine = await probeCapabilities(database);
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
      let runPostCommitOps: () => Promise<void> = async () => {};
      await database.transaction().execute(async (trx) => {
        const { api, drain, drainAfterCommit } = makeSchema(
          trx.schema,
          trx as AnyDb,
          engine,
          database
        );
        await migration.up(api);
        await drain();
        await trx
          .insertInto(MIGRATIONS_TABLE)
          .values({ name: migration.name, batch })
          .execute();
        runPostCommitOps = drainAfterCommit;
      });
      await runPostCommit(migration.name, runPostCommitOps);
    }
  } catch (error) {
    if (error instanceof KwivaError) throw error;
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
    const engine = await probeCapabilities(database);
    for (const migration of targets) {
      if (migration.down === undefined)
        throw new Error(
          `migration "${migration.name}" has no down() for rollback`
        );
      let drainPostCommit: () => Promise<void> = async () => {};
      await database.transaction().execute(async (trx) => {
        const { api, drain, drainAfterCommit } = makeSchema(
          trx.schema,
          trx as AnyDb,
          engine,
          database
        );
        await migration.down?.(api);
        await drain();
        await trx
          .deleteFrom(MIGRATIONS_TABLE)
          .where("name", "=", migration.name)
          .execute();
        drainPostCommit = drainAfterCommit;
      });
      await runPostCommit(migration.name, drainPostCommit);
    }
  } catch (error) {
    if (error instanceof Error && error.message.includes("has no down()"))
      throw error;
    if (error instanceof KwivaError) throw error;
    throw mapDbError(error);
  }
}
