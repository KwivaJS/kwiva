// Migration generation as a real diff: create → apply → re-diff → rollback,
// dropped columns, type changes, indexes/FKs, pivots, search drift, and
// unique generated names. Generated source is evaluated so the test exercises
// the exact artifact the CLI prints, including its `down`.

import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  test,
} from "bun:test";

import { sql } from "../dialect/kysely";
import { getDb } from "../runtime";
import { defineMigration } from "./define-migration";
import type { Migration } from "./define-migration";
import { generatableModels, migrateGenerate } from "./generate";
import { migrate, migrateDown } from "./runner";
import { defineModel } from "../model/define-model";
import { resetRegistry, bindModelName } from "../model/register";
import { setupTestDb, teardownTestDb } from "../tests/helpers";

/** Evaluate generated migration source with the models it references. */
function loadGenerated(
  source: string,
  scope: Record<string, object>
): Migration {
  const body = source.replace(/^export default /m, "return ");
  const names = Object.keys(scope);
  const factory = new Function("defineMigration", ...names, body) as (
    define: typeof defineMigration,
    ...models: object[]
  ) => Migration;
  return factory(
    defineMigration,
    ...names.map((name) => scope[name] as object)
  );
}

function migrationName(source: string): string {
  const match = /defineMigration\('([^']+)'/.exec(source);
  return match?.[1] ?? "";
}

async function tableExists(table: string): Promise<boolean> {
  const result = (await sql`
    select 1 from information_schema.tables
    where table_schema = 'public' and table_name = ${table}
  `.execute(getDb())) as unknown as { rows: unknown[] };
  return result.rows.length > 0;
}

async function columnExists(table: string, column: string): Promise<boolean> {
  const result = (await sql`
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = ${table}
      and column_name = ${column}
  `.execute(getDb())) as unknown as { rows: unknown[] };
  return result.rows.length > 0;
}

async function columnType(table: string, column: string): Promise<string> {
  const result = (await sql`
    select data_type from information_schema.columns
    where table_schema = 'public' and table_name = ${table}
      and column_name = ${column}
  `.execute(getDb())) as unknown as { rows: Array<{ data_type: string }> };
  return result.rows[0]?.data_type ?? "";
}

async function checkDefinition(name: string): Promise<string> {
  const result = (await sql`
    select pg_get_constraintdef(oid) as "definition" from pg_constraint
    where conname = ${name}
  `.execute(getDb())) as unknown as {
    rows: Array<{ definition: string }>;
  };
  return result.rows[0]?.definition ?? "";
}

describe("migrateGenerate diff", () => {
  beforeAll(async () => {
    await setupTestDb([]);
  });
  beforeEach(resetRegistry);
  afterAll(teardownTestDb);

  test("unique name + down: applies twice safely, re-diffs clean, rolls back", async () => {
    const Widget = defineModel((f) => ({ id: f.id(), title: f.text() }), {});
    bindModelName("Widget", Widget);
    const models = generatableModels([Widget as object]);
    const first = await migrateGenerate(models);
    expect(first.operations.some((op) => op.kind === "createTable")).toBe(true);
    expect(first.source).not.toContain("auto_generated");
    expect(migrationName(first.source)).toMatch(/^\d{4}_\d{2}_\d{2}_\d+_\d+$/);
    expect(first.source).toContain("}, (db) => {");
    const migration = loadGenerated(first.source, { Widget });
    await migrate([migration]);
    expect(await tableExists("widgets")).toBe(true);
    // Same migration again: the ledger makes it a no-op.
    await migrate([migration]);
    // A fresh diff after apply is empty, and the next name is not reused.
    const second = await migrateGenerate(models);
    expect(second.operations).toEqual([]);
    expect(migrationName(second.source)).not.toBe(migrationName(first.source));
    await migrateDown([migration]);
    expect(await tableExists("widgets")).toBe(false);
  });

  test("detects a dropped column and marks the migration irreversible", async () => {
    const V1 = defineModel(
      (f) => ({ id: f.id(), nickname: f.text().optional() }),
      {}
    );
    bindModelName("Profile", V1);
    const created = await migrateGenerate(generatableModels([V1 as object]));
    await migrate([loadGenerated(created.source, { Profile: V1 })]);
    resetRegistry();
    const V2 = defineModel((f) => ({ id: f.id() }), {});
    bindModelName("Profile", V2);
    const diff = await migrateGenerate(generatableModels([V2 as object]));
    expect(
      diff.operations.some(
        (op) => op.kind === "dropColumn" && op.column === "nickname"
      )
    ).toBe(true);
    expect(diff.source).toContain("// irreversible:");
    expect(diff.source).not.toContain("}, (db) => {");
    await migrate([loadGenerated(diff.source, { Profile: V2 })]);
    expect(await columnExists("profiles", "nickname")).toBe(false);
  });

  test("detects type/nullability changes and down restores them", async () => {
    const V1 = defineModel((f) => ({ id: f.id(), title: f.text() }), {});
    bindModelName("Note", V1);
    const created = await migrateGenerate(generatableModels([V1 as object]));
    await migrate([loadGenerated(created.source, { Note: V1 })]);
    resetRegistry();
    const V2 = defineModel(
      (f) => ({ id: f.id(), title: f.integer().optional() }),
      {}
    );
    bindModelName("Note", V2);
    const diff = await migrateGenerate(generatableModels([V2 as object]));
    expect(diff.operations.some((op) => op.kind === "alterColumn")).toBe(true);
    expect(diff.source).toContain(
      "db.alterColumn('notes', 'title', (c) => c.integer().using('\"title\"::integer').nullable())"
    );
    expect(diff.source).toContain("c.text()");
    const migration = loadGenerated(diff.source, { Note: V2 });
    await migrate([migration]);
    expect(await columnType("notes", "title")).toBe("integer");
    await migrateDown([migration]);
    expect(await columnType("notes", "title")).toBe("text");
  });

  test("detects missing FKs/indexes and drops conventional extras", async () => {
    const Boss = defineModel((f) => ({ id: f.id() }), {});
    bindModelName("Boss", Boss);
    const Pet = defineModel(
      (f) => ({
        id: f.id(),
        owner: f.belongsTo("Boss"),
        tag: f.string().indexed(),
      }),
      {}
    );
    bindModelName("Pet", Pet);
    const models = generatableModels([Boss as object, Pet as object]);
    const diff = await migrateGenerate(models);
    expect(diff.operations.some((op) => op.kind === "addForeignKey")).toBe(
      true
    );
    expect(diff.operations.some((op) => op.kind === "addIndex")).toBe(true);
    await migrate([loadGenerated(diff.source, { Boss, Pet })]);
    expect((await migrateGenerate(models)).operations).toEqual([]);
    await sql`alter table "pets" drop constraint "pets_owner_id_fk"`.execute(
      getDb()
    );
    await sql`drop index "pets_tag_idx"`.execute(getDb());
    const again = await migrateGenerate(models);
    expect(again.operations.some((op) => op.kind === "addForeignKey")).toBe(
      true
    );
    expect(
      again.operations.some(
        (op) => op.kind === "addIndex" && op.columns[0] === "tag"
      )
    ).toBe(true);
    await sql`create index "pets_legacy_idx" on "pets" ("owner_id")`.execute(
      getDb()
    );
    const extra = await migrateGenerate(models);
    expect(
      extra.operations.some(
        (op) => op.kind === "dropIndex" && op.name === "pets_legacy_idx"
      )
    ).toBe(true);
  });

  test("relation-added FK columns render explicit addColumn ops", async () => {
    const Boss = defineModel((f) => ({ id: f.id() }), {});
    bindModelName("Boss", Boss);
    const P1 = defineModel((f) => ({ id: f.id() }), {});
    bindModelName("Puppy", P1);
    const created = await migrateGenerate(
      generatableModels([Boss as object, P1 as object])
    );
    await migrate([loadGenerated(created.source, { Boss, Puppy: P1 })]);
    resetRegistry();
    bindModelName("Boss", Boss);
    const P2 = defineModel(
      (f) => ({ id: f.id(), owner: f.belongsTo("Boss") }),
      {}
    );
    bindModelName("Puppy", P2);
    const diff = await migrateGenerate(
      generatableModels([Boss as object, P2 as object])
    );
    expect(
      diff.operations.some(
        (op) => op.kind === "addColumn" && op.column.name === "owner_id"
      )
    ).toBe(true);
    // Not addColumnForModel: owner_id is a relation column, not an IR field.
    expect(diff.source).toContain("db.addColumn('puppies'");
    await migrate([loadGenerated(diff.source, { Boss, Puppy: P2 })]);
    expect(await columnExists("puppies", "owner_id")).toBe(true);
    expect(await columnExists("puppies", "boss_id")).toBe(false);
  });

  test("custom index names round-trip through createIndex", async () => {
    const Doc = defineModel((f) => ({ id: f.id(), title: f.string() }), {
      indexes: [{ columns: ["title"], name: "docs_title_custom_idx" }],
    });
    bindModelName("Doc", Doc);
    const diff = await migrateGenerate(generatableModels([Doc as object]));
    expect(diff.source).toContain(
      "db.createIndex('docs', ['title'], { name: 'docs_title_custom_idx' })"
    );
    const migration = loadGenerated(diff.source, { Doc });
    await migrate([migration]);
    expect(
      (await migrateGenerate(generatableModels([Doc as object]))).operations
    ).toEqual([]);
    await migrateDown([migration]);
  });

  test("creates pivot tables and keeps extra pivot payload columns", async () => {
    const Post = defineModel(
      (f) => ({ id: f.id(), tags: f.manyToMany("Tag") }),
      {}
    );
    bindModelName("Post", Post);
    const Tag = defineModel((f) => ({ id: f.id() }), {});
    bindModelName("Tag", Tag);
    const models = generatableModels([Post as object, Tag as object]);
    const diff = await migrateGenerate(models);
    const pivot = diff.operations.find((op) => op.kind === "createPivot");
    expect(pivot?.kind === "createPivot" ? pivot.table : "").toBe("post_tag");
    expect(diff.source).toContain("t.primary(['post_id', 'tag_id'])");
    await migrate([loadGenerated(diff.source, { Post, Tag })]);
    expect(await tableExists("post_tag")).toBe(true);
    await sql`alter table "post_tag" add column "score" integer`.execute(
      getDb()
    );
    const again = await migrateGenerate(models);
    expect(again.operations.filter((op) => op.kind === "dropColumn")).toEqual(
      []
    );
  });

  test("enum value drift rewrites the CHECK and down restores old values", async () => {
    const V1 = defineModel(
      (f) => ({ id: f.id(), state: f.enum("off", "on") }),
      {}
    );
    bindModelName("Gadget", V1);
    const created = await migrateGenerate(generatableModels([V1 as object]));
    await migrate([loadGenerated(created.source, { Gadget: V1 })]);
    resetRegistry();
    const V2 = defineModel(
      (f) => ({ id: f.id(), state: f.enum("off", "on", "idle") }),
      {}
    );
    bindModelName("Gadget", V2);
    const diff = await migrateGenerate(generatableModels([V2 as object]));
    const rewrite = diff.operations.find((op) => op.kind === "rewriteCheck");
    expect(rewrite?.kind === "rewriteCheck" ? rewrite.from : undefined).toEqual(
      ["off", "on"]
    );
    expect(diff.source).toContain(
      "db.rewriteCheck('gadgets', 'state', ['off', 'on'])"
    );
    const migration = loadGenerated(diff.source, { Gadget: V2 });
    await migrate([migration]);
    expect(await checkDefinition("gadgets_state_check")).toContain("idle");
    await migrateDown([migration]);
    expect(await checkDefinition("gadgets_state_check")).not.toContain("idle");
  });

  test("drops the search vector when a model stops declaring search", async () => {
    const V1 = defineModel((f) => ({ id: f.id(), title: f.string() }), {
      search: { fields: [{ field: "title" }] },
    });
    bindModelName("Article", V1);
    const created = await migrateGenerate(generatableModels([V1 as object]));
    expect(created.operations.some((op) => op.kind === "searchable")).toBe(
      true
    );
    await migrate([loadGenerated(created.source, { Article: V1 })]);
    expect(await columnExists("articles", "search_vector")).toBe(true);
    // A missing GIN index alone is repaired with a GIN createIndex op.
    await sql`drop index "articles_search_vector_gin"`.execute(getDb());
    const indexDiff = await migrateGenerate(generatableModels([V1 as object]));
    expect(
      indexDiff.operations.some((op) => op.kind === "addSearchIndex")
    ).toBe(true);
    await migrate([loadGenerated(indexDiff.source, { Article: V1 })]);
    resetRegistry();
    const V2 = defineModel((f) => ({ id: f.id(), title: f.string() }), {});
    bindModelName("Article", V2);
    const diff = await migrateGenerate(generatableModels([V2 as object]));
    expect(diff.operations.some((op) => op.kind === "dropSearchable")).toBe(
      true
    );
    expect(diff.source).toContain("// irreversible:");
    await migrate([loadGenerated(diff.source, { Article: V2 })]);
    expect(await columnExists("articles", "search_vector")).toBe(false);
  });
});
