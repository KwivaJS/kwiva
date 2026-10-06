// Seeders + factories — idempotent seeds, deterministic factories.

import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  test,
} from "bun:test";

import { defineFactory, resetSequences } from "../../factories/define-factory";
import { defineSeeder, seed } from "../../seeders/define-seeder";
import { db } from "../../dialect/db";
import { ALL_FIXTURES, Post } from "../fixtures/models";
import { setupTestDb, teardownTestDb, truncateAll } from "../helpers";

describe("seeders", () => {
  beforeAll(async () => {
    await setupTestDb([...ALL_FIXTURES]);
  });
  beforeEach(truncateAll);
  afterAll(teardownTestDb);

  test("seed → re-seed is idempotent (no duplicates)", async () => {
    const seedPosts = defineSeeder(async ({ db: database }) => {
      await database.upsert(
        Post as never,
        { slug: "hello" },
        { title: "Hello", slug: "hello" }
      );
    });
    await seed([{ name: "seed_posts", seeder: seedPosts }]);
    await seed([{ name: "seed_posts", seeder: seedPosts }]);
    expect(await Post.where((f) => f.slug, "hello").count()).toBe(1);
    expect(db).toBeDefined();
  });

  test("seed(name) runs one seeder; unknown name throws", async () => {
    const seedPosts = defineSeeder(async () => undefined);
    await seed([{ name: "seed_posts", seeder: seedPosts }], "seed_posts");
    await expect(
      seed([{ name: "seed_posts", seeder: seedPosts }], "nope")
    ).rejects.toThrow('unknown seeder "nope"');
  });
});

describe("factories", () => {
  beforeAll(async () => {
    await setupTestDb([...ALL_FIXTURES]);
  });
  beforeEach(async () => {
    await truncateAll();
    resetSequences();
  });
  afterAll(teardownTestDb);

  test("make() builds unsaved instances; create() persists", async () => {
    const postFactory = defineFactory(Post, (f) => ({
      title: f.sequence((n: number) => `Post ${n}`),
      body: f.lorem(1),
    }));
    const made = await postFactory.make();
    expect((made as unknown as { title: string }).title).toBe("Post 1");
    expect(await Post.count()).toBe(0);
    await postFactory.create();
    await postFactory.createMany(2);
    expect(await Post.count()).toBe(3);
    const madeMany = await postFactory.makeMany(2, { done: true } as never);
    expect(madeMany.length).toBe(2);
  });

  test("sequences are deterministic across resets", async () => {
    const postFactory = defineFactory(Post, (f) => ({
      title: f.sequence((n: number) => `Post ${n}`),
    }));
    const first = await postFactory.make();
    resetSequences();
    const again = await postFactory.make();
    expect((first as unknown as { title: string }).title).toBe(
      (again as unknown as { title: string }).title
    );
  });
});
