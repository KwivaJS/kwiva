// Declarative Postgres FTS integration (ADR-0020/ADR-0022): weighted ranking,
// rank/headline hydration, tenant + soft-delete scopes, stored vector
// materialization, generated migration source, and drift detection.

import { afterAll, beforeAll, describe, expect, test } from "bun:test";

import { sql } from "../../dialect/kysely";
import { getDb } from "../../runtime";
import { defineMigration } from "../../migrations/define-migration";
import { generatableModels, migrateGenerate } from "../../migrations/generate";
import { migrate } from "../../migrations/runner";
import { boundOf, defineModel } from "../../model/define-model";
import { setupTestDb, teardownTestDb } from "../helpers";

const Article = defineModel(
  (f) => ({
    id: f.id(),
    title: f.string(),
    body: f.text().optional(),
    tenantId: f.string(),
  }),
  {
    softDelete: true,
    tenantField: "tenantId",
    search: {
      fields: [
        { field: "title", weight: "A" },
        { field: "body", weight: "B" },
      ],
      language: "english",
    },
  }
);

const searchFields = boundOf(Article)?.ir.options.search?.fields ?? [];

async function seed(): Promise<void> {
  await Article.create({
    title: "Zebra graphql guide",
    body: "plain text",
    tenantId: "t1",
  } as never);
  await Article.create({
    title: "Alpha guide",
    body: "graphql in the body",
    tenantId: "t1",
  } as never);
  await Article.create({
    title: "Deleted graphql post",
    body: "graphql",
    tenantId: "t1",
  } as never);
  await Article.create({
    title: "Tenant graphql post",
    body: "graphql",
    tenantId: "t2",
  } as never);
  const deleted = await Article.where(
    (f) => f.title,
    "Deleted graphql post"
  ).first();
  if (deleted !== null) await Article.destroy((deleted as { id: string }).id);
}

describe("search (PGLite)", () => {
  beforeAll(async () => {
    await setupTestDb([{ name: "Article", model: Article }]);
    await migrate([
      defineMigration("001_articles_search", (db) => {
        db.searchable("articles", searchFields, { language: "english" });
      }),
    ]);
    await seed();
  });
  afterAll(teardownTestDb);

  test("search_vector column and GIN index are materialized", async () => {
    const columns = (await sql`
      SELECT column_name AS "column", data_type AS "type"
      FROM information_schema.columns
      WHERE table_name = 'articles' AND column_name = 'search_vector'
    `.execute(getDb())) as unknown as {
      rows: Array<{ column: string; type: string }>;
    };
    expect(columns.rows[0]?.type).toBe("tsvector");

    const indexes = (await sql`
      SELECT indexname AS "name" FROM pg_indexes
      WHERE tablename = 'articles' AND indexname = 'articles_search_vector_gin'
    `.execute(getDb())) as unknown as { rows: Array<{ name: string }> };
    expect(indexes.rows.length).toBe(1);
  });

  test("weight A outranks weight B by default", async () => {
    const rows = await Article.search("graphql").tenant("t1").get();
    expect(rows.length).toBe(2); // t1 only, soft-deleted excluded
    expect(rows[0]?.title).toBe("Zebra graphql guide");
    expect(rows[1]?.title).toBe("Alpha guide");
  });

  test("tenant and soft-delete scopes still apply", async () => {
    const all = await Article.search("graphql").tenant("t1").get();
    expect(
      all.every((r) => (r as { tenantId: string }).tenantId === "t1")
    ).toBe(true);
    expect(all.some((r) => r.title === "Deleted graphql post")).toBe(false);
    expect(all.some((r) => r.title === "Tenant graphql post")).toBe(false);
    expect((await Article.search("graphql").tenant("t2").get()).length).toBe(1);
    expect(
      (await Article.search("graphql").tenant("t1").withTrashed().get()).length
    ).toBe(3);
  });

  test("rank + headline hydrate as searchRank / headline", async () => {
    const rows = (await Article.search("graphql", {
      includeRank: true,
      includeSnippet: true,
    })
      .tenant("t1")
      .get()) as unknown as Array<Record<string, unknown>>;
    expect(typeof rows[0]?.["searchRank"]).toBe("number");
    expect(typeof rows[0]?.["headline"]).toBe("string");
    expect(String(rows[0]?.["headline"]).toLowerCase()).toContain("graphql");
  });

  test("explicit orderBy wins over rank ordering", async () => {
    const rows = await Article.search("graphql")
      .tenant("t1")
      .orderBy((f) => f.title, "asc")
      .get();
    expect(rows[0]?.title).toBe("Alpha guide");
  });

  test("count() honours the search predicate", async () => {
    expect(await Article.search("graphql").tenant("t1").count()).toBe(2);
  });
});

describe("search drift + missing declaration", () => {
  beforeAll(async () => {
    await setupTestDb([{ name: "Article", model: Article }]);
  });
  afterAll(teardownTestDb);

  test("migrateGenerate flags missing vector/index, then clears it", async () => {
    const before = await migrateGenerate(
      generatableModels([Article as object])
    );
    expect(before.operations.some((o) => o.kind === "searchable")).toBe(true);
    expect(before.source).toContain("db.searchable(");
    expect(before.source).toContain("weight: 'A'");

    await migrate([
      defineMigration("001_articles_search", (db) => {
        db.searchable("articles", searchFields, { language: "english" });
      }),
    ]);
    const after = await migrateGenerate(generatableModels([Article as object]));
    expect(after.operations.some((o) => o.kind === "searchable")).toBe(false);
  });

  test("missing search declaration throws SEARCH_NOT_CONFIGURED", () => {
    const Plain = defineModel((f) => ({ id: f.id(), title: f.string() }), {});
    try {
      Plain.search("anything");
      throw new Error("expected .search() to throw");
    } catch (error) {
      const code = (error as { code?: string }).code;
      expect(code).toBe("SEARCH_NOT_CONFIGURED");
      expect(String((error as Error).message)).toContain(
        "declares no search fields"
      );
    }
  });
});
