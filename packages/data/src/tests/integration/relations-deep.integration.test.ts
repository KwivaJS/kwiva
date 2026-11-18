// Through + polymorphic relations — batched eager loads, lazy loads, and the
// "never N+1" invariant (one follow-up per relation, one extra for through).

import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  test,
} from "bun:test";

import { setQueryListener } from "../../query/compiler";
import { sql } from "../../dialect/kysely";
import { getDb } from "../../runtime";
import {
  ALL_DEEP_FIXTURES,
  Article,
  Customer,
  Label,
  Note,
  Order,
  Photo,
  Shop,
} from "../fixtures/relations-deep";
import { setupTestDb, teardownTestDb, truncateAll } from "../helpers";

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

describe("relations · through + polymorphic", () => {
  beforeAll(async () => {
    await setupTestDb([...ALL_DEEP_FIXTURES]);
    await sql`CREATE TABLE IF NOT EXISTS labelables (
      labelable_type text NOT NULL,
      labelable_id uuid NOT NULL,
      label_id uuid NOT NULL,
      PRIMARY KEY (labelable_type, labelable_id, label_id)
    )`.execute(getDb());
  });
  beforeEach(truncateAll);
  afterAll(teardownTestDb);

  async function seedShop() {
    const shop = await Shop.create({ name: "Kwiva" });
    const shopId = (shop as unknown as { id: string }).id;
    for (const name of ["Ada", "Linus"]) {
      const customer = await Customer.create({ name, shopId } as never);
      const customerId = (customer as unknown as { id: string }).id;
      await Order.create({ reference: `${name}-1`, customerId } as never);
      await Order.create({ reference: `${name}-2`, customerId } as never);
    }
    return { shop, shopId };
  }

  test("hasManyThrough batches parent → through → target", async () => {
    const { shopId } = await seedShop();
    const found = await Shop.with("orders").findOrFail(shopId);
    const orders = (found as unknown as { orders: unknown[] }).orders;
    expect(orders.length).toBe(4);
  });

  test("hasOneThrough returns the first matched target", async () => {
    const { shopId } = await seedShop();
    const found = await Shop.with("firstOrder").findOrFail(shopId);
    const first = (found as unknown as { firstOrder: { reference: string } })
      .firstOrder;
    expect(typeof first.reference).toBe("string");
  });

  test("through eager load stays batched as breadth grows", async () => {
    await seedShop();
    await seedShop();
    const queries = await countQueries(async () => {
      const shops = await Shop.with("orders").get();
      expect(shops.length).toBe(2);
      for (const shop of shops) {
        expect((shop as unknown as { orders: unknown[] }).orders.length).toBe(
          4
        );
      }
    });
    // The listener counts compiler selects: parents + targets. The through
    // table is a direct read (same as the manyToMany pivot), so it stays
    // constant — 2 for two shops, not 1 + 2N.
    expect(queries).toBe(2);
  });

  async function seedMorph() {
    const article = await Article.create({ title: "R2b" });
    const photo = await Photo.create({ url: "/x.png" });
    const articleId = (article as unknown as { id: string }).id;
    const photoId = (photo as unknown as { id: string }).id;
    await Note.create({
      body: "on article",
      notableId: articleId,
      notableType: "Article",
    } as never);
    await Note.create({
      body: "on photo",
      notableId: photoId,
      notableType: "Photo",
    } as never);
    const label = await Label.create({ name: "wave-1" });
    const labelId = (label as unknown as { id: string }).id;
    await getDb()
      .insertInto("labelables")
      .values([
        {
          labelable_type: "Article",
          labelable_id: articleId,
          label_id: labelId,
        },
        { labelable_type: "Photo", labelable_id: photoId, label_id: labelId },
      ])
      .execute();
    return { article, photo, articleId, photoId };
  }

  test("morphMany isolates notes by owner type", async () => {
    await seedMorph();
    const articles = await Article.with("notes").get();
    const photos = await Photo.with("notes").get();
    const articleNotes = (
      articles[0] as unknown as { notes: Array<{ body: string }> }
    ).notes;
    const photoNotes = (
      photos[0] as unknown as { notes: Array<{ body: string }> }
    ).notes;
    expect(articleNotes.map((n) => n.body)).toEqual(["on article"]);
    expect(photoNotes.map((n) => n.body)).toEqual(["on photo"]);
  });

  test("morphTo lazy load returns the concrete owner", async () => {
    await seedMorph();
    const notes = await Note.all();
    const owners: string[] = [];
    for (const note of notes) {
      const owner = (await (
        note as unknown as { notable: { load(): Promise<unknown> } }
      ).notable.load()) as { title?: string; url?: string };
      owners.push(owner.title ?? owner.url ?? "?");
    }
    expect(owners.sort()).toEqual(["/x.png", "R2b"]);
  });

  test("morphToMany joins through the shared pivot", async () => {
    await seedMorph();
    const articles = await Article.with("labels").get();
    const photos = await Photo.with("labels").get();
    const articleLabels = (
      articles[0] as unknown as { labels: Array<{ name: string }> }
    ).labels;
    const photoLabels = (
      photos[0] as unknown as { labels: Array<{ name: string }> }
    ).labels;
    expect(articleLabels.map((l) => l.name)).toEqual(["wave-1"]);
    expect(photoLabels.map((l) => l.name)).toEqual(["wave-1"]);
  });
});
