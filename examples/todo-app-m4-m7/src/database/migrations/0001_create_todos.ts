import { defineMigration } from "@kwivajs/data";

/** Create the `todos` table (columns mirror the Todo model IR). */
export const createTodos = defineMigration(
  "0001_create_todos",
  (db) => {
    db.createTable("todos", (t) => {
      t.id();
      t.addColumn("title", (c) => c.string());
      t.addColumn("done", (c) => c.boolean().default(false));
      t.addColumn("owner_id", (c) => c.uuid());
      t.timestamps();
      t.softDeletes();
    });
  },
  (db) => {
    db.dropTable("todos");
  }
);
