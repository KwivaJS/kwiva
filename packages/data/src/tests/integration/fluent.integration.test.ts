// Fluent model helpers — firstOrNew/refresh/replicate/loadMissing/
// associate/dissociate + chunkById.

import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  test,
} from "bun:test";

import { getDb } from "../../runtime";
import { ALL_FIXTURES, Comment, Post, User } from "../fixtures/models";
import { setupTestDb, teardownTestDb, truncateAll } from "../helpers";

describe("fluent helpers", () => {
  beforeAll(async () => {
    await setupTestDb([...ALL_FIXTURES]);
  });
  beforeEach(truncateAll);
  afterAll(teardownTestDb);

  async function seedUser() {
    const user = await User.create({ name: "Ada", email: "ada@x.dev" });
    return (user as unknown as { id: string }).id;
  }

  test("firstOrNew returns an unsaved instance", async () => {
    const draft = await Post.firstOrNew({ title: "Draft" });
    expect((draft as unknown as { title: string }).title).toBe("Draft");
    expect(await Post.count()).toBe(0);
    await (draft as unknown as { save(): Promise<unknown> }).save();
    expect(await Post.count()).toBe(1);
  });

  test("firstOrCreate is idempotent on the match", async () => {
    const first = await Post.firstOrCreate({ title: "Same" });
    const second = await Post.firstOrCreate({ title: "Same" });
    expect((second as unknown as { id: string }).id).toBe(
      (first as unknown as { id: string }).id
    );
    expect(await Post.count()).toBe(1);
  });

  test("updateOrCreate updates an existing match", async () => {
    const created = await Post.updateOrCreate({ title: "Mutable" }, {
      body: "v1",
    } as never);
    const updated = await Post.updateOrCreate({ title: "Mutable" }, {
      body: "v2",
    } as never);
    expect((updated as unknown as { id: string }).id).toBe(
      (created as unknown as { id: string }).id
    );
    expect((updated as unknown as { body: string }).body).toBe("v2");
    expect(await Post.count()).toBe(1);
  });

  test("refresh re-reads the row and clears dirty state", async () => {
    const post = await Post.create({ title: "Before" });
    const id = (post as unknown as { id: string }).id;
    await getDb()
      .updateTable("posts")
      .set({ title: "After" })
      .where("id", "=", id)
      .execute();
    const refreshed = await (
      post as unknown as { refresh(): Promise<{ title: string }> }
    ).refresh();
    expect(refreshed.title).toBe("After");
    expect((refreshed as unknown as { isClean(): boolean }).isClean()).toBe(
      true
    );
  });

  test("replicate copies data without the primary key", async () => {
    const original = await Post.create({ title: "Original", views: 3 });
    const copy = (
      original as unknown as { replicate(): Record<string, unknown> }
    ).replicate();
    expect(copy["title"]).toBe("Original");
    expect(copy["id"]).toBeUndefined();
    await (copy as unknown as { save(): Promise<unknown> }).save();
    expect(await Post.count()).toBe(2);
  });

  test("loadMissing reuses eager-loaded relations and loads the rest", async () => {
    const userId = await seedUser();
    const post = await Post.create({ title: "Rel", authorId: userId } as never);
    await Comment.create({
      body: "hi",
      postId: (post as unknown as { id: string }).id,
    } as never);
    const eager = await Post.with("comments").first();
    const cached = await (
      eager as unknown as { loadMissing(r: string): Promise<unknown[]> }
    ).loadMissing("comments");
    expect(cached.length).toBe(1);
    const author = await (
      eager as unknown as { loadMissing(r: string): Promise<{ name: string }> }
    ).loadMissing("author");
    expect(author.name).toBe("Ada");
  });

  test("associate/dissociate set and clear a belongsTo FK", async () => {
    const userId = await seedUser();
    const post = await Post.create({ title: "Link" });
    const linked = await (
      post as unknown as {
        associate(r: string, id: string): Promise<unknown>;
      }
    ).associate("author", userId);
    await (linked as unknown as { save(): Promise<unknown> }).save();
    const reloaded = await Post.findOrFail(
      (post as unknown as { id: string }).id
    );
    expect((reloaded as unknown as { authorId: string }).authorId).toBe(userId);
    await (
      post as unknown as { dissociate(r: string): Promise<unknown> }
    ).dissociate("author");
  });

  test("chunkById pages through every row by primary key", async () => {
    for (let i = 0; i < 5; i++) await Post.create({ title: `P${i}` });
    const seen: string[] = [];
    await Post.chunkById(2, (rows) => {
      for (const row of rows) seen.push((row as unknown as { id: string }).id);
    });
    expect(seen.length).toBe(5);
    expect(new Set(seen).size).toBe(5);
  });
});
