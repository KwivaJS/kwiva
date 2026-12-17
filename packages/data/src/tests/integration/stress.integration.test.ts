// Stress and concurrency behavior on whichever engine the suite runs on
// (in-memory PGlite by default, real PostgreSQL with KWIVA_TEST_DATABASE_URL).
// Assertions are about correctness under concurrency, not timing.

import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  test,
} from "bun:test";

import { defineModel } from "../../model/define-model";
import { setQueryListener } from "../../query/processors";
import { transaction } from "../../runtime";
import { setupTestDb, teardownTestDb, truncateAll } from "../helpers";

const StressAuthor = defineModel((f) => ({
  id: f.id(),
  name: f.string(),
}));

const StressBook = defineModel((f) => ({
  id: f.id(),
  author: f.belongsTo("StressAuthor").optional(),
  title: f.string(),
  views: f.integer().default(0),
}));

const MODELS = [
  { name: "StressAuthor", model: StressAuthor },
  { name: "StressBook", model: StressBook },
];

describe("stress", () => {
  beforeAll(async () => {
    await setupTestDb(MODELS);
  });
  beforeEach(truncateAll);
  afterAll(teardownTestDb);

  test("50 concurrent creates all persist", async () => {
    const rows = await Promise.all(
      Array.from({ length: 50 }, (_, n) =>
        StressBook.create({ title: `c${n}` })
      )
    );
    const ids = new Set(rows.map((row) => (row as { id: string }).id));
    expect(ids.size).toBe(50);
    expect(await StressBook.count()).toBe(50);
  }, 60_000);

  test("20 concurrent transactions each commit their own row", async () => {
    await Promise.all(
      Array.from({ length: 20 }, (_, n) =>
        transaction(async () => {
          await StressBook.create({ title: `t${n}` });
        })
      )
    );
    expect(await StressBook.count()).toBe(20);
  }, 60_000);

  test("a failed nested transaction rolls back only its savepoint", async () => {
    await transaction(async () => {
      await StressBook.create({ title: "outer" });
      await transaction(async () => {
        await StressBook.create({ title: "inner" });
        throw new Error("inner fails");
      }).catch(() => undefined);
    });
    expect(await StressBook.where((f) => f.title, "outer").count()).toBe(1);
    expect(await StressBook.where((f) => f.title, "inner").count()).toBe(0);
  }, 60_000);

  test("100 concurrent reads stay correct", async () => {
    await StressBook.insert(
      Array.from({ length: 10 }, (_, n) => ({ title: `r${n}` })) as never
    );
    const counts = await Promise.all(
      Array.from({ length: 100 }, () => StressBook.count())
    );
    expect(new Set(counts)).toEqual(new Set([10]));
  }, 60_000);

  test("eager loading 100 books stays at two queries", async () => {
    const authors = await Promise.all(
      Array.from({ length: 5 }, (_, n) =>
        StressAuthor.create({ name: `a${n}` })
      )
    );
    await StressBook.insert(
      Array.from({ length: 100 }, (_, n) => ({
        title: `e${n}`,
        authorId: (authors[n % authors.length] as { id: string }).id,
      })) as never
    );
    let queries = 0;
    setQueryListener(() => {
      queries += 1;
    });
    try {
      const rows = await StressBook.with("author").get();
      expect(rows).toHaveLength(100);
      for (const row of rows) {
        expect(
          (row as unknown as { author: { name: string } }).author.name
        ).toMatch(/^a\d$/);
      }
      // One query for the books, one for the batched authors.
      expect(queries).toBe(2);
    } finally {
      setQueryListener(undefined);
    }
  }, 60_000);

  test("chunkById page sizes add up over 1000 rows", async () => {
    await StressBook.insert(
      Array.from({ length: 1000 }, (_, n) => ({ title: `p${n}` })) as never
    );
    const seen = new Set<string>();
    await StressBook.chunkById(250, (page) => {
      expect(page.length).toBeLessThanOrEqual(250);
      for (const row of page) seen.add((row as { id: string }).id);
    });
    expect(seen.size).toBe(1000);
  }, 120_000);
});
