// pgvector integration (ADR-0144) against a real Postgres with pgvector.
//
// PGLite (the default dev/test driver) does not bundle the vector contrib, so
// this suite is skipped unless KWIVA_TEST_DATABASE_URL points at a disposable
// Postgres where `create extension vector` succeeds. The compile, capability
// and IR tests cover the PGLite path; nothing here fakes an integration pass.

import { afterAll, beforeAll, describe, expect, test } from "bun:test";

import { closeDatabase, configureDatabase, sql } from "../../dialect/kysely";
import { getDb } from "../../runtime";
import { defineModel } from "../../model/define-model";
import { bindModelName, resetRegistry } from "../../model/register";
import { defineMigration } from "../../migrations/define-migration";
import { migrate } from "../../migrations/runner";

const url = process.env["KWIVA_TEST_DATABASE_URL"];

const VectorDoc = defineModel(
  (f) => ({
    id: f.id(),
    title: f.string(),
    embedding: f.vector({ dimensions: 3 }).optional(),
    tenantId: f.string(),
  }),
  {
    softDelete: true,
    tenantField: "tenantId",
    search: { fields: [{ field: "title", weight: "A" }] },
  }
);

describe.skipIf(url === undefined)("vector integration (pgvector)", () => {
  beforeAll(async () => {
    await closeDatabase().catch(() => undefined);
    configureDatabase({ driver: "postgres", url });
    resetRegistry();
    bindModelName("VectorDoc", VectorDoc);
    await sql`create extension if not exists vector`.execute(getDb());
    await migrate([
      defineMigration("vector_docs", (db) => {
        db.dropTableIfExists("vector_docs");
        db.createTableForModel(VectorDoc);
        db.searchable("vector_docs", [{ field: "title", weight: "A" }]);
        db.vectorIndex("vector_docs", "embedding", { metric: "cosine" });
      }),
    ]);
    await VectorDoc.tenant("t1").create({
      title: "Graphql guide",
      embedding: [1, 0, 0],
      tenantId: "t1",
    });
    await VectorDoc.tenant("t1").create({
      title: "Cooking guide",
      embedding: [0, 1, 0],
      tenantId: "t1",
    });
    await VectorDoc.tenant("t2").create({
      title: "Graphql other tenant",
      embedding: [0, 0, 1],
      tenantId: "t2",
    });
    const doomed = await VectorDoc.tenant("t1")
      .where((f) => f.title, "Cooking guide")
      .first();
    if (doomed !== null) await VectorDoc.destroy((doomed as { id: string }).id);
  });

  afterAll(async () => {
    await sql`drop table if exists "vector_docs"`.execute(getDb());
    await closeDatabase();
    resetRegistry();
  });

  test("vector values round-trip as number[]", async () => {
    const row = await VectorDoc.tenant("t1")
      .where((f) => f.title, "Graphql guide")
      .firstOrFail();
    expect(row.embedding).toEqual([1, 0, 0]);
  });

  test("nearest orders by cosine distance within the tenant", async () => {
    const rows = await VectorDoc.tenant("t1")
      .nearest((f) => f.embedding, [1, 0, 0])
      .get();
    expect(rows.map((row) => row.title)).toEqual(["Graphql guide"]);
  });

  test("selectDistance projects the metric", async () => {
    const row = (await VectorDoc.tenant("t1")
      .selectDistance((f) => f.embedding, [1, 0, 0], { as: "distance" })
      .nearest((f) => f.embedding, [1, 0, 0])
      .first()) as unknown as Record<string, unknown> | null;
    expect(row?.["distance"]).toBeCloseTo(0, 5);
  });

  test("hybrid search + nearest respects tenant and soft delete", async () => {
    const rows = await VectorDoc.tenant("t1")
      .search("guide")
      .nearest((f) => f.embedding, [1, 0, 0])
      .get();
    expect(rows.map((row) => row.title)).toEqual(["Graphql guide"]);
  });
});
