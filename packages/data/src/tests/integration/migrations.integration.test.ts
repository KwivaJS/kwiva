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

import { getDb } from "../../runtime";
import { defineMigration } from "../../migrations/define-migration";
import { generatableModels, migrateGenerate } from "../../migrations/generate";
import { migrate, migrateDown, migrateStatus } from "../../migrations/runner";
import { defineModel } from "../../model/define-model";
import { bindModelName } from "../../model/register";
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
          t.addColumn("name", (c) => c.string().unique());
        });
        db.addComment("widgets", "Test widgets.");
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
        t.addColumn("label", (c) =>
          c.text().nullable().comment("Human label.")
        );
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
    bindModelName("Widget", Widget);
    const first = await migrateGenerate(generatableModels([Widget as object]));
    expect(
      first.operations.some(
        (op) => op.kind === "createTable" && op.table === "widgets"
      )
    ).toBe(true);
    expect(first.source).toContain("defineMigration");
    expect(first.source).toContain("createTableForModel(Widget)");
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
    bindModelName("Gadget", Gadget);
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

  test("name-first DSL: timestamps, softDeletes, ulid, enum, comments", async () => {
    const everything = defineMigration(
      "001_everything",
      (db) => {
        db.createTable("events_log", (t) => {
          t.id().primary();
          t.addColumn("code", (c) => c.ulid().unique());
          t.addColumn("kind", (c) => c.enum("a", "b").default("a"));
          t.addColumn("note", (c) => c.text().nullable().comment("Free text."));
          t.timestamps();
          t.softDeletes();
        });
        db.addComment("events_log", "Append-only log.");
      },
      (db) => {
        db.dropTable("events_log");
      }
    );
    await migrate([everything]);
    const cols = (await getDb()
      .selectFrom("information_schema.columns")
      .select(["column_name", "data_type", "is_nullable"])
      .where("table_name", "=", "events_log")
      .execute()) as Array<{
      column_name: string;
      data_type: string;
      is_nullable: string;
    }>;
    const byName = new Map(cols.map((c) => [c.column_name, c]));
    expect(byName.get("code")?.data_type).toBe("text");
    expect(byName.get("kind")?.data_type).toBe("text");
    expect(byName.get("created_at")?.is_nullable).toBe("YES");
    expect(byName.get("deleted_at")?.is_nullable).toBe("YES");
    // Enum values enforced + table comment stored.
    await expect(
      getDb()
        .insertInto("events_log")
        .values({ id: crypto.randomUUID(), kind: "zzz" })
        .execute()
    ).rejects.toThrow();
    const { sql } = await import("../../dialect/kysely");
    const comment =
      (await sql`SELECT obj_description('events_log'::regclass) AS "comment"`.execute(
        getDb()
      )) as unknown as { rows: Array<{ comment: string | null }> };
    expect(comment.rows[0]?.comment).toBe("Append-only log.");
    await migrateDown([everything]);
  });

  test("DSL validation: missing type and empty name throw", async () => {
    const { makeTableBuilder } = await import("../../migrations/ddl");
    expect(() =>
      makeTableBuilder({ columns: [] }).addColumn("x", () => undefined)
    ).toThrow('column "x": no type selected');
    expect(() =>
      makeTableBuilder({ columns: [] }).addColumn("", (c) => c.string())
    ).toThrow("column name must not be empty");
  });
});
