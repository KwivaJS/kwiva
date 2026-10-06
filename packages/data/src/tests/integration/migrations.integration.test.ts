// Migration runner + drift — generate → apply → status → down, plus an
// enum CHECK drift case, on isolated in-memory PGLite.

import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  test,
} from "bun:test";

import { getDb } from "../../dialect/db";
import { defineMigration } from "../../migrations/define-migration";
import {
  generatableModels,
  migrate,
  migrateDown,
  migrateGenerate,
  migrateStatus,
} from "../../migrations/migrate";
import { defineModel } from "../../model/define-model";
import { registerModel } from "../../model/register";
import { setupTestDb, teardownTestDb, truncateAll } from "../helpers";

describe("migrations", () => {
  beforeAll(async () => {
    await setupTestDb([]);
  });
  beforeEach(truncateAll);
  afterAll(teardownTestDb);

  test("apply → status → down round-trips", async () => {
    const createWidgets = defineMigration(
      "001_create_widgets",
      (db) => {
        db.createTable("widgets", (t) => {
          t.id().primary();
          t.string("name").unique();
        });
      },
      (db) => {
        db.dropTable("widgets");
      }
    );
    expect((await migrateStatus([createWidgets])).pending).toEqual([
      "001_create_widgets",
    ]);
    await migrate([createWidgets]);
    expect((await migrateStatus([createWidgets])).pending).toEqual([]);
    expect((await migrateStatus([createWidgets])).applied).toEqual([
      "001_create_widgets",
    ]);
    // Table is usable.
    await getDb()
      .insertInto("widgets")
      .values({ id: crypto.randomUUID(), name: "w" })
      .execute();
    expect(
      ((await getDb().selectFrom("widgets").selectAll().execute()) as unknown[])
        .length
    ).toBe(1);
    await migrateDown([createWidgets]);
    expect((await migrateStatus([createWidgets])).pending).toEqual([
      "001_create_widgets",
    ]);
  });

  test("migrateDown without down() throws", async () => {
    const irreversible = defineMigration("001_irreversible", (db) => {
      db.createTable("things", (t) => {
        t.id().primary();
      });
    });
    await migrate([irreversible]);
    await expect(migrateDown([irreversible])).rejects.toThrow("has no down()");
  });

  test("migrateGenerate diffs IR against live schema", async () => {
    const Widget = defineModel(
      (f) => ({
        id: f.id(),
        name: f.string().unique(),
        status: f.enum("new", "used"),
      }),
      {}
    );
    registerModel("Widget", Widget);
    const first = await migrateGenerate(generatableModels([Widget as object]));
    expect(
      first.operations.some(
        (op) => op.kind === "createTable" && op.table === "widgets"
      )
    ).toBe(true);
    expect(first.source).toContain("defineMigration");
    expect(first.source).toContain("createTable('widgets'");
    // Apply the generated shape manually, then re-diff: only CHECK/enum drift may remain.
    const { syncSchema } = await import("../helpers");
    await syncSchema();
    const second = await migrateGenerate(generatableModels([Widget as object]));
    expect(second.operations.filter((op) => op.kind === "createTable")).toEqual(
      []
    );
  });

  test("enum CHECK drift is detected", async () => {
    const Gadget = defineModel(
      (f) => ({
        id: f.id(),
        state: f.enum("off", "on"),
      }),
      {}
    );
    registerModel("Gadget", Gadget);
    const { syncSchema } = await import("../helpers");
    await syncSchema();
    // Simulate drift: drop the CHECK straight in SQL.
    const { sql } = await import("../../dialect/kysely");
    await sql`ALTER TABLE "gadgets" DROP CONSTRAINT IF EXISTS "gadgets_state_check"`.execute(
      getDb()
    );
    const diff = await migrateGenerate(generatableModels([Gadget as object]));
    expect(
      diff.operations.some(
        (op) => op.kind === "rewriteCheck" && op.table === "gadgets"
      )
    ).toBe(true);
  });
});
