// Model-derived migration ops on isolated in-memory PGLite.

import { afterAll, beforeAll, describe, expect, test } from "bun:test";

import { getDb } from "../runtime";
import { defineMigration } from "./define-migration";
import { migrate } from "./runner";
import { defineModel } from "../model/define-model";
import { bindModelName } from "../model/register";
import { setupTestDb, teardownTestDb } from "../tests/helpers";

describe("model-derived ops", () => {
  beforeAll(async () => {
    await setupTestDb([]);
  });
  afterAll(teardownTestDb);

  test("createTableForModel + addForeignKeyForModel + addColumnForModel", async () => {
    const Workspace = defineModel((f) => ({ name: f.text() }));
    bindModelName("Workspace", Workspace);
    const Ticket = defineModel((f) => ({
      title: f.text(),
      workspace: f.belongsTo("Workspace"),
    }));
    bindModelName("Ticket", Ticket);

    await migrate([
      defineMigration("001_workspaces", (db) => {
        db.createTableForModel(Workspace);
      }),
      defineMigration("002_tickets", (db) => {
        db.createTableForModel(Ticket);
        db.addForeignKeyForModel(Ticket, "workspace", { onDelete: "cascade" });
      }),
      defineMigration("003_add_column", (db) => {
        db.addColumnForModel(Ticket, "note", (t) =>
          t.addColumn("note", (c) => c.string().nullable())
        );
      }),
    ]);

    const tables = (
      (await getDb()
        .selectFrom("information_schema.tables" as never)
        .select("table_name" as never)
        .execute()) as Array<{ table_name: string }>
    ).map((r) => r.table_name);
    expect(tables).toContain("tickets");
    expect(tables).toContain("workspaces");
  });
});
