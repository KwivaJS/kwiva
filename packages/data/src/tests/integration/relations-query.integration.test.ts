// Relation-aware query filters — has / whereHas / whereDoesntHave /
// withCount / withAggregate over direct, through, and polymorphic relations.

import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  test,
} from "bun:test";

import { sql } from "../../dialect/kysely";
import { getDb } from "../../runtime";
import {
  ALL_DEEP_FIXTURES,
  Article,
  Customer,
  Label,
  Note,
  Order,
  Shop,
} from "../fixtures/relations-deep";
import { setupTestDb, teardownTestDb, truncateAll } from "../helpers";

type AnyRow = Record<string, unknown>;

describe("relations · query filters", () => {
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

  async function seed(): Promise<{ shopId: string }> {
    const shop = await Shop.create({ name: "Kwiva" });
    const shopId = (shop as unknown as AnyRow).id as string;
    for (const name of ["Ada", "Linus"]) {
      const customer = await Customer.create({ name, shopId } as never);
      const customerId = (customer as unknown as AnyRow).id as string;
      for (const suffix of ["a", "b"]) {
        await Order.create({
          reference: `${name}-${suffix}`,
          customerId,
        } as never);
      }
    }
    return { shopId };
  }

  test("has() keeps parents with a matching relation row", async () => {
    await seed();
    await Shop.create({ name: "Empty" });
    expect(await Shop.has("customers").count()).toBe(1);
    expect(await Shop.whereDoesntHave("customers").count()).toBe(1);
  });

  test("has() traverses through relations", async () => {
    await seed();
    await Shop.create({ name: "Empty" });
    expect(await Shop.has("orders").count()).toBe(1);
    expect(await Shop.whereDoesntHave("orders").count()).toBe(1);
  });

  test("has(rel, op, n) filters by aggregate count", async () => {
    await seed();
    expect(await Customer.has("orders", "=", 2).count()).toBe(2);
    expect(await Customer.has("orders", ">", 2).count()).toBe(0);
    expect(await Customer.has("orders", ">=", 1).count()).toBe(2);
  });

  test("whereHas() filters the target through a sub-builder", async () => {
    await seed();
    const orders = await Order.whereHas("customer", (q) =>
      q.where("name", "Ada")
    ).get();
    expect(orders.length).toBe(2);
    for (const order of orders)
      expect(String((order as unknown as AnyRow).reference)).toStartWith("Ada");
  });

  test("orWhereHas() unions the predicates", async () => {
    const { shopId } = await seed();
    await Shop.create({ name: "Empty" });
    const shops = await Shop.where("id", shopId)
      .orWhereHas("customers", (q) => q.where("name", "Linus"))
      .get();
    expect(shops.length).toBeGreaterThanOrEqual(1);
  });

  test("withCount() attaches camelCase counts to every row", async () => {
    await seed();
    const customers = await Customer.withCount("orders").get();
    expect(customers.length).toBe(2);
    for (const customer of customers) {
      expect((customer as unknown as AnyRow).ordersCount).toBe(2);
    }
    const shop = (await Shop.withCount("customers", "total").get())[0]!;
    expect((shop as unknown as AnyRow).total).toBe(2);
  });

  test("withAggregate() names the column and aggregates", async () => {
    await seed();
    const shop = (
      await Shop.withAggregate("customers", "*", "count").get()
    )[0]!;
    expect((shop as unknown as AnyRow).customersCount).toBe(2);
  });

  test("belongsTo counts resolve through the parent FK", async () => {
    await seed();
    const order = (await Order.withCount("customer").get())[0]!;
    expect((order as unknown as AnyRow).customerCount).toBe(1);
  });

  test("polymorphic filters use the morph type + key columns", async () => {
    const article = await Article.create({ title: "A" });
    const articleId = (article as unknown as AnyRow).id as string;
    await Note.create({
      body: "first",
      notableId: articleId,
      notableType: "Article",
    } as never);
    await Article.create({ title: "B" });
    expect(await Article.has("notes").count()).toBe(1);
    const counted = (await Article.withCount("notes").get()).find(
      (row) => (row as unknown as AnyRow).id === articleId
    )!;
    expect((counted as unknown as AnyRow).notesCount).toBe(1);
  });

  test("morphToMany counts pivot membership", async () => {
    const article = await Article.create({ title: "A" });
    const label = await Label.create({ name: "news" });
    const labelId = (label as unknown as AnyRow).id as string;
    await sql`INSERT INTO labelables (labelable_type, labelable_id, label_id)
      VALUES ('Article', ${(article as unknown as AnyRow).id}, ${labelId})`.execute(
      getDb()
    );
    expect(await Article.has("labels").count()).toBe(1);
    const counted = (await Article.withCount("labels").get())[0]!;
    expect((counted as unknown as AnyRow).labelsCount).toBe(1);
  });

  test("morphTo cannot be filtered in SQL", () => {
    expect(() => Note.has("notable")).toThrow(/morphTo/);
  });

  test("through relations reject aggregate columns", () => {
    expect(() => Shop.withCount("orders")).toThrow(/through/);
  });
});
