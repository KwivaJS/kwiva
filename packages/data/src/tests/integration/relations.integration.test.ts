// Relations integration tests — `.with()` eager loading (breadth-first,
// one follow-up per relation, never N+1) and instance `.load()`.

import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  test,
} from "bun:test";

import { setQueryListener } from "../../query/compiler";
import { ALL_FIXTURES, Comment, Post, Tag, User } from "../fixtures/models";
import { setupTestDb, teardownTestDb, truncateAll } from "../helpers";

/** Count executed queries via the compiler funnel hook. */
async function countQueries(fn: () => Promise<unknown>): Promise<number> {
  let n = 0;
  setQueryListener(() => {
    n++;
  });
  try {
    await fn();
    return n;
  } finally {
    setQueryListener(undefined);
  }
}

describe("relations", () => {
  beforeAll(async () => {
    await setupTestDb([...ALL_FIXTURES]);
  });
  beforeEach(truncateAll);
  afterAll(teardownTestDb);

  async function seedGraph(suffix = "") {
    const ada = await User.create({ name: "Ada", email: `ada${suffix}@x.dev` });
    const post = await Post.create({
      title: `Relations${suffix}`,
      authorId: (ada as unknown as { id: string }).id,
    } as never);
    await Comment.create({
      body: "First!",
      postId: (post as unknown as { id: string }).id,
    } as never);
    await Comment.create({
      body: "Second",
      postId: (post as unknown as { id: string }).id,
    } as never);
    const tag = await Tag.create({ name: `kwiva${suffix}` });
    // Attach via the pivot table directly (manyToMany writers land with M4+).
    const { getDb: db } = await import("../../dialect/db");
    await db()
      .insertInto("post_tag")
      .values({
        post_id: (post as unknown as { id: string }).id,
        tag_id: (tag as unknown as { id: string }).id,
      })
      .execute();
    return { ada, post, tag };
  }

  test("belongsTo lazy load (`post.author.load()`)", async () => {
    const { post } = await seedGraph();
    const found = (await Post.findOrFail(
      (post as unknown as { id: string }).id
    )) as unknown as {
      author: { load(): Promise<unknown> };
    };
    const author = (await found.author.load()) as unknown as { name: string };
    expect(author?.name).toBe("Ada");
  });

  test("hasMany lazy load (`post.comments.load()`)", async () => {
    const { post } = await seedGraph();
    const found = (await Post.findOrFail(
      (post as unknown as { id: string }).id
    )) as unknown as {
      comments: { load(): Promise<unknown> };
    };
    const comments = (await found.comments.load()) as unknown[];
    expect(comments.length).toBe(2);
  });

  test("eager `.with()` loads in one follow-up per relation (no N+1)", async () => {
    await seedGraph("-a");
    await seedGraph("-b");
    const queries = await countQueries(async () => {
      const posts = await Post.with(
        (f) => f.author,
        (f) => f.comments
      ).get();
      expect(posts.length).toBe(2);
      for (const post of posts) {
        const p = post as unknown as {
          author: { name: string };
          comments: unknown[];
        };
        expect(p.author.name).toBe("Ada");
        expect(p.comments.length).toBe(2);
      }
    });
    // 1 (posts) + 1 (authors batch) + 1 (comments batch) = 3, not 1+2N.
    expect(queries).toBe(3);
  });

  test("lazy load without eager costs N+1 (documents the eager win)", async () => {
    await seedGraph("-a");
    await seedGraph("-b");
    const queries = await countQueries(async () => {
      const posts = await Post.all();
      for (const post of posts) {
        const p = post as unknown as {
          author: { load(): Promise<unknown> };
          comments: { load(): Promise<unknown> };
        };
        await p.author.load();
        await p.comments.load();
      }
    });
    // 1 (posts) + 2 authors + 2 comments = 5, linear in N.
    expect(queries).toBe(5);
  });

  test("manyToMany eager load via pivot", async () => {
    await seedGraph();
    const posts = await Post.with((f) => f.tags).get();
    expect(posts.length).toBe(1);
    const tags = (posts[0] as unknown as { tags: unknown[] }).tags;
    expect(tags.length).toBe(1);
    expect((tags[0] as { name: string }).name).toBe("kwiva");
  });

  test("unknown relation throws a helpful error", async () => {
    await seedGraph();
    await expect(Post.with("nope").get()).rejects.toThrow(
      'unknown relation "nope"'
    );
  });
});
