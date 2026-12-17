// Batch rollback is all-or-nothing: every applied migration of the batch must
// be provided and have a `down` before any of them runs.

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
import { migrate, migrateDown } from "./runner";
import { setupTestDb, teardownTestDb, truncateAll } from "../tests/helpers";

async function tableExists(table: string): Promise<boolean> {
  const result = (await sql`
    select 1 from information_schema.tables
    where table_schema = 'public' and table_name = ${table}
  `.execute(getDb())) as unknown as { rows: unknown[] };
  return result.rows.length > 0;
}

describe("migrateDown batch preflight", () => {
  beforeAll(async () => {
    await setupTestDb([]);
  });
  afterAll(teardownTestDb);

  test("runs no down when one migration of the batch has none", async () => {
    const first = defineMigration(
      "001_first",
      (db) => db.createTable("firsts", (t) => void t.id().primary()),
      (db) => db.dropTable("firsts")
    );
    const second = defineMigration("002_second", (db) =>
      db.createTable("seconds", (t) => void t.id().primary())
    );
    await migrate([first, second]);
    await expect(migrateDown([first, second])).rejects.toThrow("has no down()");
    expect(await tableExists("firsts")).toBe(true);
    expect(await tableExists("seconds")).toBe(true);
  });

  test("runs no down when a batch migration is not provided", async () => {
    const a = defineMigration(
      "001_as",
      (db) => db.createTable("as", (t) => void t.id().primary()),
      (db) => db.dropTable("as")
    );
    const b = defineMigration(
      "002_bs",
      (db) => db.createTable("bs", (t) => void t.id().primary()),
      (db) => db.dropTable("bs")
    );
    await migrate([a, b]);
    await expect(migrateDown([a])).rejects.toThrow("not provided");
    expect(await tableExists("as")).toBe(true);
    expect(await tableExists("bs")).toBe(true);
  });

  test("rolls back a fully reversible batch in reverse order", async () => {
    const a = defineMigration(
      "001_cs",
      (db) => db.createTable("cs", (t) => void t.id().primary()),
      (db) => db.dropTable("cs")
    );
    const b = defineMigration(
      "002_ds",
      (db) => db.createTable("ds", (t) => void t.id().primary()),
      (db) => db.dropTable("ds")
    );
    await migrate([a, b]);
    await migrateDown([a, b]);
    expect(await tableExists("cs")).toBe(false);
    expect(await tableExists("ds")).toBe(false);
  });
});

describe("migrateDown rollback selection", () => {
  beforeAll(async () => {
    await setupTestDb([]);
  });
  beforeEach(truncateAll);
  afterAll(teardownTestDb);

  test("steps=2 rolls back two batches, newest first", async () => {
    const order: string[] = [];
    const a = defineMigration(
      "001_es",
      (db) => db.createTable("es", (t) => void t.id().primary()),
      (db) => {
        order.push("001_es");
        db.dropTable("es");
      }
    );
    const b = defineMigration(
      "002_fs",
      (db) => db.createTable("fs", (t) => void t.id().primary()),
      (db) => {
        order.push("002_fs");
        db.dropTable("fs");
      }
    );
    await migrate([a]); // batch 1
    await migrate([a, b]); // batch 2: b only
    await migrateDown([a, b], undefined, { steps: 2 });
    expect(order).toEqual(["002_fs", "001_es"]);
    expect(await tableExists("es")).toBe(false);
    expect(await tableExists("fs")).toBe(false);
  });

  test("toBatch=0 rolls back all batches", async () => {
    const a = defineMigration(
      "001_gs",
      (db) => db.createTable("gs", (t) => void t.id().primary()),
      (db) => db.dropTable("gs")
    );
    const b = defineMigration(
      "002_hs",
      (db) => db.createTable("hs", (t) => void t.id().primary()),
      (db) => db.dropTable("hs")
    );
    const c = defineMigration(
      "003_is",
      (db) => db.createTable("is", (t) => void t.id().primary()),
      (db) => db.dropTable("is")
    );
    await migrate([a]); // batch 1
    await migrate([a, b]); // batch 2
    await migrate([a, b, c]); // batch 3
    await migrateDown([a, b, c], undefined, { toBatch: 0 });
    expect(await tableExists("gs")).toBe(false);
    expect(await tableExists("hs")).toBe(false);
    expect(await tableExists("is")).toBe(false);
  });

  test("toBatch takes precedence over steps", async () => {
    const a = defineMigration(
      "001_js",
      (db) => db.createTable("js", (t) => void t.id().primary()),
      (db) => db.dropTable("js")
    );
    const b = defineMigration(
      "002_ks",
      (db) => db.createTable("ks", (t) => void t.id().primary()),
      (db) => db.dropTable("ks")
    );
    await migrate([a]); // batch 1
    await migrate([a, b]); // batch 2
    await migrateDown([a, b], undefined, { steps: 1, toBatch: 0 });
    expect(await tableExists("js")).toBe(false);
    expect(await tableExists("ks")).toBe(false);
  });

  test("invalid steps throws", async () => {
    for (const steps of [0, -1, 1.5]) {
      await expect(migrateDown([], undefined, { steps })).rejects.toThrow(
        "steps must be a positive integer"
      );
    }
  });

  test("invalid toBatch throws", async () => {
    for (const toBatch of [-1, 0.5]) {
      await expect(migrateDown([], undefined, { toBatch })).rejects.toThrow(
        "toBatch must be a non-negative integer"
      );
    }
  });

  test("preflight refuses when a migration in the second batch is missing", async () => {
    const a = defineMigration(
      "001_ls",
      (db) => db.createTable("ls", (t) => void t.id().primary()),
      (db) => db.dropTable("ls")
    );
    const b = defineMigration(
      "002_ms",
      (db) => db.createTable("ms", (t) => void t.id().primary()),
      (db) => db.dropTable("ms")
    );
    await migrate([a]); // batch 1
    await migrate([a, b]); // batch 2
    await expect(migrateDown([a], undefined, { steps: 2 })).rejects.toThrow(
      "not provided"
    );
    expect(await tableExists("ls")).toBe(true);
    expect(await tableExists("ms")).toBe(true);
  });
});
