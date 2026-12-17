// Migration runner — apply/status/rollback against the migrations table.
//
// Each migration file runs in its own transaction; the `kwiva_migrations`
// ledger records name + batch for status and rollback ordering. Ops marked
// `afterCommit` run outside the transaction after it commits; a failure there
// is loud and names the migration as already applied (it cannot roll back).

import type { KyselyInstance } from "../dialect/kysely";

import { KwivaError } from "@kwivajs/core";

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
        // One runner at a time across processes. The applied set was read
        // before the lock, so re-check the ledger under it: a concurrent
        // runner may have applied this migration while we waited.
        await sql`select pg_advisory_xact_lock(hashtext('kwiva:migrations')::bigint)`.execute(
          trx
        );
        const already = await trx
          .selectFrom(MIGRATIONS_TABLE)
          .select("name")
          .where("name", "=", migration.name)
          .executeTakeFirst();
        if (already !== undefined) return;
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

/** List applied + pending migration names (read-only: never creates the ledger). */
export async function migrateStatus(
  migrations: Migration[],
  db?: AnyDb
): Promise<{ applied: string[]; pending: string[] }> {
  const database = dbOrAmbient(db);
  try {
    const present = await sql<{ present: boolean }>`
      select exists (
        select 1 from information_schema.tables
        where table_schema = 'public' and table_name = ${MIGRATIONS_TABLE}
      ) as present
    `.execute(database);
    const applied =
      present.rows[0]?.present === true
        ? (
            (await database
              .selectFrom(MIGRATIONS_TABLE)
              .select("name")
              .orderBy("name")
              .execute()) as Array<{ name: string }>
          ).map((r) => r.name)
        : [];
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

/** Which applied batches `migrateDown` rolls back. */
export interface RollbackOptions {
  /** Number of most recent batches to roll back (default 1). */
  steps?: number;
  /** Roll back every batch newer than this batch number (overrides steps). */
  toBatch?: number;
}

function validateRollbackOptions(options: RollbackOptions): void {
  if (
    options.steps !== undefined &&
    (!Number.isInteger(options.steps) || options.steps <= 0)
  )
    throw new Error(
      `invalid rollback steps ${String(options.steps)}: steps must be a positive integer`
    );
  if (
    options.toBatch !== undefined &&
    (!Number.isInteger(options.toBatch) || options.toBatch < 0)
  )
    throw new Error(
      `invalid rollback toBatch ${String(options.toBatch)}: toBatch must be a non-negative integer`
    );
}

/**
 * Resolve the batches selected by `options` and verify every one can be rolled
 * back before any `down` runs: each applied name must be provided and have a
 * `down()`. Targets are ordered newest batch first, reverse name order within
 * a batch.
 */
async function rollbackTargets(
  database: AnyDb,
  migrations: Migration[],
  options: RollbackOptions = {}
): Promise<Migration[]> {
  const rows = (await database
    .selectFrom(MIGRATIONS_TABLE)
    .select(["name", "batch"])
    .orderBy("batch", "desc")
    .execute()) as Array<{ name: string; batch: number }>;
  if (rows.length === 0) return [];
  const batches = [...new Set(rows.map((row) => row.batch))].sort(
    (a, b) => b - a
  );
  const toBatch = options.toBatch;
  const selected =
    toBatch !== undefined
      ? batches.filter((batch) => batch > toBatch)
      : batches.slice(0, options.steps ?? 1);
  const byName = new Map(
    migrations.map((migration) => [migration.name, migration])
  );
  const targets: Migration[] = [];
  for (const batch of selected) {
    const batchNames = rows
      .filter((row) => row.batch === batch)
      .map((row) => row.name)
      .sort((a, b) => (a < b ? -1 : 1))
      .reverse();
    const missing = batchNames.filter((name) => !byName.has(name));
    if (missing.length > 0)
      throw new KwivaError(
        "MIGRATION",
        `cannot roll back batch ${String(batch)}: migration ${missing
          .map((name) => `"${name}"`)
          .join(", ")} ${missing.length === 1 ? "is" : "are"} not provided`
      );
    const batchTargets = batchNames.map(
      (name) => byName.get(name) as Migration
    );
    const noDown = batchTargets.filter(
      (migration) => migration.down === undefined
    );
    if (noDown.length > 0)
      throw new Error(
        `cannot roll back batch ${String(batch)}: migration "${noDown[0]?.name}" has no down() for rollback`
      );
    targets.push(...batchTargets);
  }
  return targets;
}

/**
 * Roll back the most recent batch (or the batches selected by `options`).
 * All-or-nothing: every selected batch is preflighted before any `down` runs.
 */
export async function migrateDown(
  migrations: Migration[],
  db?: AnyDb,
  options: RollbackOptions = {}
): Promise<void> {
  validateRollbackOptions(options);
  const database = dbOrAmbient(db);
  try {
    await ensureMigrationsTable(database);
    const targets = await rollbackTargets(database, migrations, options);
    if (targets.length === 0) return;
    const engine = await probeCapabilities(database);
    for (const migration of targets) {
      let drainPostCommit: () => Promise<void> = async () => {};
      await database.transaction().execute(async (trx) => {
        await sql`select pg_advisory_xact_lock(hashtext('kwiva:migrations')::bigint)`.execute(
          trx
        );
        // Another runner may have rolled this batch back while we waited.
        const stillApplied = await trx
          .selectFrom(MIGRATIONS_TABLE)
          .select("name")
          .where("name", "=", migration.name)
          .executeTakeFirst();
        if (stillApplied === undefined) return;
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
