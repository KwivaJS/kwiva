// Query surface integration tests — every documented retrieval + mutation
// (10-database.md#query-builder) against an isolated in-memory PGLite.

import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  test,
} from "bun:test";

import { ALL_FIXTURES, Post } from "../fixtures/models";
import { setupTestDb, teardownTestDb, truncateAll } from "../helpers";
import { transaction } from "../../runtime";

async function seedPosts() {
  await Post.create({ title: "Hello", done: false, views: 5 } as never);
  await Post.create({ title: "World", done: true, views: 150 } as never);
  await Post.create({ title: "Draft post", done: false, views: 200 } as never);
}

describe("query builder", () => {
  beforeAll(async () => {
    await setupTestDb([...ALL_FIXTURES]);
  });
  beforeEach(truncateAll);
  afterAll(teardownTestDb);

  test("all() returns every record", async () => {
    await seedPosts();
    expect((await Post.all()).length).toBe(3);
  });

  test("where equality + get()", async () => {
    await seedPosts();
    const done = await Post.where((f) => f.done, true).get();
    expect(done.length).toBe(1);
    expect(done[0]?.title).toBe("World");
  });

  test("where operator", async () => {
    await seedPosts();
    const popular = await Post.where((f) => f.views, ">", 100).get();
    expect(popular.length).toBe(2);
  });

  test("where chained (AND)", async () => {
    await seedPosts();
    const rows = await Post.where((f) => f.done, false)
      .where((f) => f.views, ">", 100)
      .get();
    expect(rows.length).toBe(1);
    expect(rows[0]?.title).toBe("Draft post");
  });

  test("orWhere", async () => {
    await seedPosts();
    const mixed = await Post.where((f) => f.done, true)
      .orWhere((f) => f.title, "like", "%Draft%")
      .get();
    expect(mixed.length).toBe(2);
  });

  test("orWhere keeps left-associative precedence across a later where", async () => {
    await seedPosts();
    const rows = await Post.where((f) => f.done, false)
      .where((f) => f.views, ">", 10)
      .orWhere((f) => f.title, "like", "%World%")
      .where((f) => f.views, "<", 250)
      .get();
    expect(rows.map((row) => row.title)).toEqual(["World", "Draft post"]);
  });

  test("whereIn / whereNotIn", async () => {
    await seedPosts();
    const all = await Post.all();
    const ids = all.map((p) => (p as unknown as { id: string }).id);
    const subset = await Post.whereIn((f) => f.id, [ids[0] as string]).get();
    expect(subset.length).toBe(1);
    const rest = await Post.whereNotIn((f) => f.id, [ids[0] as string]).get();
    expect(rest.length).toBe(2);
  });

  test("empty whereIn matches nothing, empty whereNotIn matches everything", async () => {
    await seedPosts();
    expect(await Post.whereIn((f) => f.id, []).get()).toEqual([]);
    expect((await Post.whereNotIn((f) => f.id, []).get()).length).toBe(3);
  });

  test("whereNull / whereNotNull", async () => {
    await Post.create({ title: "No body" } as never);
    await Post.create({ title: "Has body", body: "x" } as never);
    expect((await Post.whereNull((f) => f.body).get()).length).toBe(1);
    expect((await Post.whereNotNull((f) => f.body).get()).length).toBe(1);
  });

  test("whereBetween + whereLike", async () => {
    await seedPosts();
    expect(
      (await Post.whereBetween((f) => f.views, [10, 160]).get()).length
    ).toBe(1);
    expect((await Post.whereLike((f) => f.title, "%hello%").get()).length).toBe(
      1
    );
  });

  test("orderBy + limit + offset", async () => {
    await seedPosts();
    const page = await Post.orderBy((f) => f.views, "desc")
      .limit(2)
      .offset(1)
      .get();
    expect(page.length).toBe(2);
    expect(page[0]?.title).toBe("World");
  });

  test("select() picks fields (typed)", async () => {
    await seedPosts();
    const titles = await Post.select(
      (f) => f.title,
      (f) => f.done
    ).get();
    expect(titles.length).toBe(3);
    expect(Object.keys(titles[0] as object).sort()).toEqual(["done", "title"]);
  });

  test("distinct()", async () => {
    await Post.create({ title: "Same", done: true } as never);
    await Post.create({ title: "Same", done: true } as never);
    const unique = await Post.select((f) => f.title)
      .distinct()
      .get();
    expect(unique.length).toBe(1);
  });

  test("find / findOrFail", async () => {
    const created = await Post.create({ title: "Find me" } as never);
    const id = (created as unknown as { id: string }).id;
    expect(((await Post.find(id)) as unknown as { title: string })?.title).toBe(
      "Find me"
    );
    expect(await Post.find("nope")).toBeNull();
    await expect(Post.findOrFail("nope")).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
  });

  test("first / firstOrFail", async () => {
    await seedPosts();
    const first = await Post.where((f) => f.done, true).first();
    expect((first as unknown as { title: string })?.title).toBe("World");
    await expect(
      Post.where((f) => f.done, true)
        .where((f) => f.views, ">", 1000)
        .firstOrFail()
    ).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
  });

  test("firstOrCreate / updateOrCreate", async () => {
    const a = await Post.firstOrCreate(
      { title: "Once" } as never,
      { done: true } as never
    );
    const b = await Post.firstOrCreate(
      { title: "Once" } as never,
      { done: true } as never
    );
    expect((a as unknown as { id: string }).id).toBe(
      (b as unknown as { id: string }).id
    );
    const updated = await Post.updateOrCreate(
      { title: "Once" } as never,
      { done: false } as never
    );
    expect((updated as unknown as { done: boolean }).done).toBe(false);
  });

  test("count / min / max / sum / avg / exists", async () => {
    await seedPosts();
    expect(await Post.where((f) => f.done, true).count()).toBe(1);
    expect(await Post.min((f) => f.views)).toBe(5);
    expect(await Post.max((f) => f.views)).toBe(200);
    expect(await Post.sum((f) => f.views)).toBe(355);
    expect(await Post.avg((f) => f.views)).toBeCloseTo(118.33, 1);
    expect(await Post.where((f) => f.done, true).exists()).toBe(true);
    expect(await Post.where((f) => f.views, ">", 9999).exists()).toBe(false);
  });

  test("forUpdate / forShare compile and run inside a transaction", async () => {
    await seedPosts();
    const locked = await transaction(async () =>
      Post.orderBy((f) => f.views)
        .forUpdate()
        .first()
    );
    expect((locked as unknown as { title: string }).title).toBe("Hello");
    const shared = await transaction(async () =>
      Post.orderBy((f) => f.views)
        .forShare()
        .first()
    );
    expect((shared as unknown as { title: string }).title).toBe("Hello");
  });

  test("paginate returns a length-aware page", async () => {
    await seedPosts();
    const page = await Post.orderBy((f) => f.views).paginate(1, 2);
    expect(page.data).toHaveLength(2);
    expect(page.total).toBe(3);
    expect(page.page).toBe(1);
    expect(page.perPage).toBe(2);
    expect(page.lastPage).toBe(2);
    expect(page.hasMore).toBe(true);
    const last = await Post.orderBy((f) => f.views).paginate(2, 2);
    expect(last.data).toHaveLength(1);
    expect(last.hasMore).toBe(false);
    await expect(Post.paginate(0, 2)).rejects.toThrow("page");
    await expect(Post.paginate(1, 0)).rejects.toThrow("perPage");
  });

  test("pluck / value", async () => {
    await seedPosts();
    const titles = await Post.pluck((f) => f.title);
    expect(titles.sort()).toEqual(["Draft post", "Hello", "World"]);
    expect(await Post.where((f) => f.done, true).value((f) => f.title)).toBe(
      "World"
    );
    expect(
      await Post.where((f) => f.views, ">", 9999).value((f) => f.title)
    ).toBeNull();
  });

  test("chunk / lazy / cursor", async () => {
    await seedPosts();
    const seen: string[] = [];
    await Post.chunk(2, (rows) => {
      for (const row of rows)
        seen.push((row as unknown as { title: string }).title);
    });
    expect(seen.sort()).toEqual(["Draft post", "Hello", "World"]);
    const lazyTitles: string[] = [];
    for await (const row of Post.lazy(2))
      lazyTitles.push((row as unknown as { title: string }).title);
    expect(lazyTitles.length).toBe(3);
    const cursorTitles: string[] = [];
    for await (const row of Post.cursor())
      cursorTitles.push((row as unknown as { title: string }).title);
    expect(cursorTitles.length).toBe(3);
  });

  test("builders are immutable and reusable", async () => {
    await seedPosts();
    const base = Post.where((f) => f.views, ">", 0);
    const first = await base.first();
    const all = await base.get();
    expect(first).not.toBeNull();
    expect(all).toHaveLength(3);
    const limited = base.limit(1);
    expect(await limited.get()).toHaveLength(1);
    expect(await base.get()).toHaveLength(3);
  });

  test("logical grouping", async () => {
    await seedPosts();
    const results = await Post.where((f) => f.done, false)
      .where((q) => {
        q.where((f) => f.views, ">", 100).orWhere(
          (f) => f.title,
          "like",
          "%Hello%"
        );
      })
      .get();
    expect(results.length).toBe(2);
  });

  test("mass update + increment / decrement", async () => {
    await seedPosts();
    expect(await Post.where((f) => f.done, false).update({ done: true })).toBe(
      2
    );
    expect(await Post.where((f) => f.done, true).count()).toBe(3);
    await Post.where((f) => f.title, "Hello").increment((f) => f.views);
    expect(
      await Post.where((f) => f.title, "Hello").value((f) => f.views)
    ).toBe(6);
    await Post.where((f) => f.title, "Hello").decrement((f) => f.views, 2);
    expect(
      await Post.where((f) => f.title, "Hello").value((f) => f.views)
    ).toBe(4);
  });

  test("mass delete + destroy", async () => {
    await seedPosts();
    expect(await Post.where((f) => f.done, true).delete()).toBe(1);
    const one = await Post.where((f) => f.done, false).firstOrFail();
    expect(await Post.destroy((one as unknown as { id: string }).id)).toBe(
      true
    );
    expect(await Post.destroy("missing")).toBe(false);
  });

  test("column-string refs pass through", async () => {
    await seedPosts();
    const recent = await Post.where((f) => f.done, false)
      .orderBy("views", "desc")
      .limit(10)
      .get();
    expect(recent.length).toBe(2);
  });

  test("unique violation maps to CONFLICT", async () => {
    await expect(
      Post.create({ title: "x", slug: "dup" } as never)
    ).resolves.toBeDefined();
    await expect(
      Post.create({ title: "y", slug: "dup" } as never)
    ).rejects.toMatchObject({ code: "CONFLICT" });
  });
});
