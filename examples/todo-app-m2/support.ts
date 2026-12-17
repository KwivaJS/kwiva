// Test support: create the todos table (public @kwivajs/* surface only).
import { getDb } from "@kwivajs/data";

export async function syncTestSchema(): Promise<void> {
  const db = getDb();
  await db.schema
    .createTable("todos")
    .ifNotExists()
    .addColumn("id", "uuid", (c) => c.primaryKey())
    .addColumn("title", "text", (c) => c.notNull())
    .addColumn("done", "boolean", (c) => c.notNull().defaultTo(false))
    .addColumn("created_at", "timestamptz", (c) => c.notNull())
    .addColumn("updated_at", "timestamptz", (c) => c.notNull())
    .addColumn("deleted_at", "timestamptz")
    .execute();
}
