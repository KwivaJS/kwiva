// Test helpers: per-test isolated in-memory PGLite + schema sync from IR.
//
// Each test gets a FRESH database (hermetic, no cross-test leakage):
// `setupTestDb()` in `beforeEach`, `teardownTestDb()` in `afterEach`.
// Schema is created from the model IR (tables + FK columns + indexes).

import pluralize from "pluralize";

import { getDb } from "../runtime";
import { closeDatabase, configureDatabase } from "../dialect/kysely";
import type { PgliteExtension } from "../dialect/config";
import { sql } from "../dialect/kysely";
import { columnsFromIR } from "../migrations/ddl";
import { boundOf } from "../model/define-model";
import { pivotTable } from "../query/naming";
import {
  bindModelName,
  registeredModels,
  resetRegistry,
  resolveModel,
} from "../model/register";

// Dynamic DDL boundary (same pattern as query/compiler.ts).
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyCol = any;

/** Register models by const name (mirrors discovery binding). */
export function registerFixtures(
  models: Array<{ name: string; model: object }>
): void {
  resetRegistry();
  for (const { name, model } of models) {
    bindModelName(name, model);
  }
}

/** Fresh in-memory PGLite, schema synced, models registered. */
export async function setupTestDb(
  models: Array<{ name: string; model: object }>,
  options: { extensions?: readonly PgliteExtension[] } = {}
): Promise<void> {
  await closeDatabase().catch(() => undefined);
  resetRegistry();
  for (const { name, model } of models) {
    bindModelName(name, model);
  }
  // Opt into a real PostgreSQL server for the same suite:
  //   KWIVA_TEST_DATABASE_URL=postgres://user@host:5432/db bun test
  // The URL must point at a DISPOSABLE database: each file starts from an
  // empty public schema so files cannot see each other's tables.
  const url = process.env["KWIVA_TEST_DATABASE_URL"];
  if (url !== undefined) {
    configureDatabase({ driver: "postgres", url });
    await sql`drop schema public cascade`.execute(getDb());
    await sql`create schema public`.execute(getDb());
  } else {
    configureDatabase({
      driver: "pglite",
      ...(options.extensions !== undefined
        ? { extensions: options.extensions }
        : {}),
    });
  }
  await syncSchema();
}

export async function teardownTestDb(): Promise<void> {
  await closeDatabase().catch(() => undefined);
  resetRegistry();
}

/** Empty every registered table (+ pivots, + migrations log). Fast per-test reset. */
export async function truncateAll(): Promise<void> {
  const db = getDb();
  const tables = new Set<string>();
  for (const model of registeredModels()) {
    const bound = boundOf(model);
    if (bound?.table === undefined) continue;
    tables.add(bound.table);
    for (const relation of Object.values(bound.ir.relations)) {
      if (relation.type !== "manyToMany") continue;
      const target = boundOf(resolveModel(relation.target));
      if (target?.table === undefined) continue;
      tables.add(relation.through ?? pivotTable(bound.table, target.table));
    }
  }
  tables.add("kwiva_migrations");
  if (tables.size === 0) return;
  const existing = new Set(
    (
      (await sql`SELECT table_name AS "t" FROM information_schema.tables WHERE table_schema = 'public'`.execute(
        db
      )) as unknown as { rows: Array<{ t: string }> }
    ).rows.map((r) => r.t)
  );
  const targets = [...tables].filter((t) => existing.has(t));
  if (targets.length === 0) return;
  const list = targets.map((t) => `"${t}"`).join(", ");
  await sql`TRUNCATE ${sql.raw(list)} RESTART IDENTITY CASCADE`.execute(db);
}

/** CREATE TABLE for every registered model (IR-driven, incl. FKs + pivots). */
export async function syncSchema(): Promise<void> {
  const db = getDb();
  for (const model of registeredModels()) {
    const bound = boundOf(model);
    if (bound === undefined || bound.table === undefined) continue;
    const table = bound.table;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let create: any = db.schema.createTable(table).ifNotExists();
    for (const col of columnsFromIR(bound.ir)) {
      create = create.addColumn(col.name, col.type, (b: AnyCol) => {
        let c: AnyCol = b;
        if (col.primary === true) c = c.primaryKey();
        if (col.nullable !== true) c = c.notNull();
        if (col.unique === true) c = c.unique();
        if (col.default !== undefined) c = c.defaultTo(col.default);
        if (col.check !== undefined) c = c.check(sql.raw(col.check));
        return c;
      });
    }
    await create.execute();
    // FK constraints for belongsTo.
    for (const relation of Object.values(bound.ir.relations)) {
      if (relation.type !== "belongsTo") continue;
      try {
        const target = boundOf(resolveModel(relation.target));
        if (target?.table === undefined) continue;
        const fk = `${relation.name}_id`;
        await sql`alter table ${sql.table(table)} add constraint ${sql.ref(`${table}_${fk}_fkey`)} foreign key (${sql.ref(fk)}) references ${sql.table(target.table)} ("id")`.execute(
          db
        );
      } catch {
        continue;
      }
    }
    // Indexes (single + composite, unique + plain).
    for (const index of bound.ir.indexes) {
      const name = `${table}_${index.columns.join("_")}_${index.unique ? "uniq" : "idx"}`;
      let q = db.schema.createIndex(name).ifNotExists();
      q = (index.unique ? q.unique() : q) as typeof q;
      await q.on(table).columns(index.columns).execute();
    }
    for (const field of Object.values(bound.ir.fields)) {
      if (field.unique && !field.primaryKey) {
        await db.schema
          .createIndex(`${table}_${field.column}_uniq`)
          .ifNotExists()
          .unique()
          .on(table)
          .column(field.column)
          .execute();
      } else if (field.indexed && !field.primaryKey) {
        await db.schema
          .createIndex(`${table}_${field.column}_idx`)
          .ifNotExists()
          .on(table)
          .column(field.column)
          .execute();
      }
    }
    // Enum CHECK constraints (idempotent: skip when already present).
    const existingChecks = new Set(
      (
        (await sql`SELECT conname AS "name" FROM pg_constraint WHERE contype = 'c' AND connamespace = 'public'::regnamespace`.execute(
          db
        )) as unknown as { rows: Array<{ name: string }> }
      ).rows.map((r) => r.name)
    );
    for (const field of Object.values(bound.ir.fields)) {
      if (field.kind !== "enum" || field.enumValues === undefined) continue;
      const name = `${table}_${field.column}_check`;
      if (existingChecks.has(name)) continue;
      const list = field.enumValues
        .map((v) => `'${v.replace(/'/g, "''")}'`)
        .join(", ");
      await sql`alter table ${sql.table(table)} add constraint ${sql.ref(name)} check (${sql.ref(field.column)} in (${sql.raw(list)}))`.execute(
        db
      );
    }
  }
  // Pivot tables for manyToMany.
  for (const model of registeredModels()) {
    const bound = boundOf(model);
    if (bound === undefined || bound.table === undefined) continue;
    for (const relation of Object.values(bound.ir.relations)) {
      if (relation.type !== "manyToMany") continue;
      const target = boundOf(resolveModel(relation.target));
      if (target?.table === undefined) continue;
      const pivot = relation.through ?? pivotTable(bound.table, target.table);
      const aCol = `${pluralize.singular(bound.table)}_id`;
      const bCol = `${pluralize.singular(target.table)}_id`;
      await db.schema
        .createTable(pivot)
        .ifNotExists()
        .addColumn(aCol, "uuid", (c) => c.notNull())
        .addColumn(bCol, "uuid", (c) => c.notNull())
        .addPrimaryKeyConstraint(`${pivot}_pkey`, [aCol, bCol])
        .execute();
    }
  }
}
