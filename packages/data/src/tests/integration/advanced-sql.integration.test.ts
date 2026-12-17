// Advanced SQL surface: group by/having, unions, CTEs, window functions and
// JSON operators, executed against an isolated in-memory PGlite.

import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  test,
} from "bun:test";

import { defineModel } from "../../model/define-model";
import { setupTestDb, teardownTestDb, truncateAll } from "../helpers";

const Author = defineModel((f) => ({ id: f.id(), name: f.string() }));

const Book = defineModel(
  (f) => ({
    id: f.id(),
    author: f.belongsTo("Author"),
    title: f.string(),
    views: f.integer().default(0),
    meta: f.json<Record<string, unknown>>().optional(),
  }),
  {}
);

const MODELS = [
  { name: "Author", model: Author },
  { name: "Book", model: Book },
];

let adaId = "";
let bobId = "";

async function seed(): Promise<void> {
  const ada = await Author.create({ name: "Ada" });
  const bob = await Author.create({ name: "Bob" });
  adaId = (ada as unknown as { id: string }).id;
  bobId = (bob as unknown as { id: string }).id;
  await Book.create({
    title: "low",
    authorId: adaId,
    views: 10,
    meta: { nested: { level: 1 }, tags: ["x"] },
  });
  await Book.create({
    title: "mid",
    authorId: adaId,
    views: 50,
    meta: { nested: { level: 2 }, tags: ["x", "y"] },
  });
  await Book.create({
    title: "high",
    authorId: bobId,
    views: 200,
    meta: { nested: { level: 2 }, tags: ["y"] },
  });
  await Book.create({ title: "top", authorId: bobId, views: 500 });
}

describe("advanced SQL", () => {
  beforeAll(async () => {
    await setupTestDb(MODELS);
  });
  beforeEach(async () => {
    await truncateAll();
    await seed();
  });
  afterAll(teardownTestDb);

  test("group by + having filters groups", async () => {
    const rows = await Book.select((f) => f.authorId)
      .groupBy((f) => f.authorId)
      .having((f) => f.authorId, "=", adaId)
      .get();
    expect(rows).toHaveLength(1);
    expect((rows[0] as unknown as { authorId: string }).authorId).toBe(adaId);
  });

  test("union combines both selects", async () => {
    const rows = await Book.where((f) => f.views, ">", 100)
      .select((f) => f.title)
      .union((q) =>
        q
          .from("books")
          .select((f) => f.title as string)
          .where("views", "<=", 100)
      )
      .get();
    expect(
      rows.map((row) => (row as unknown as { title: string }).title).sort()
    ).toEqual(["high", "low", "mid", "top"]);
  });

  test("withCte compiles and runs", async () => {
    const rows = await Book.withCte("noop", (q) =>
      q.from("books").select((f) => f.id as string)
    ).get();
    expect(rows).toHaveLength(4);
  });

  test("window function partitions and ranks", async () => {
    const rows = (await Book.selectWindow("row_number", {
      as: "rn",
      partitionBy: [(f) => f.authorId],
      orderBy: [{ field: (f) => f.views, dir: "desc" }],
    }).get()) as unknown as Array<{ rn: number; views: number }>;
    const ranks = rows.map((row) => row.rn).sort((a, b) => a - b);
    expect(ranks).toEqual([1, 1, 2, 2]);
  });

  test("JSON path comparison", async () => {
    const rows = await Book.whereJson((f) => f.meta, "nested.level", 2).get();
    expect(rows).toHaveLength(2);
  });

  test("JSONB containment", async () => {
    const rows = await Book.whereJsonContains((f) => f.meta, {
      tags: ["x"],
    }).get();
    expect(rows).toHaveLength(2);
  });
});
