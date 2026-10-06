// Dialect behavior — nested transactions (savepoints) and error mapping,
// on isolated in-memory PGLite.

import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  test,
} from "bun:test";

import { getDb, transaction } from "../../dialect/db";
import { ALL_FIXTURES, Post } from "../fixtures/models";
import { setupTestDb, teardownTestDb, truncateAll } from "../helpers";

describe("dialect", () => {
  beforeAll(async () => {
    await setupTestDb([...ALL_FIXTURES]);
  });
  beforeEach(truncateAll);
  afterAll(teardownTestDb);

  test("nested transactions use savepoints (inner rollback keeps outer)", async () => {
    await transaction(async () => {
      await Post.create({ title: "Outer" } as never);
      await transaction(async () => {
        await Post.create({ title: "Inner" } as never);
        throw new Error("rollback inner");
      }).catch(() => undefined);
    }).catch(() => undefined);
    // Outer committed (its own transaction succeeded); inner rolled back.
    // Note: the outer fn did not throw, so it committed.
    expect(await Post.where((f) => f.title, "Outer").count()).toBe(1);
    expect(await Post.where((f) => f.title, "Inner").count()).toBe(0);
  });

  test("outer rollback discards everything", async () => {
    await transaction(async () => {
      await Post.create({ title: "Doomed" } as never);
      throw new Error("rollback outer");
    }).catch(() => undefined);
    expect(await Post.where((f) => f.title, "Doomed").count()).toBe(0);
  });

  test("not-null violation maps to VALIDATION", async () => {
    // Explicit null title flows through the model to the NOT NULL column.
    await expect(Post.create({ title: null } as never)).rejects.toMatchObject({
      code: "VALIDATION",
    });
  });

  test("unconfigured database throws a helpful error", async () => {
    const { closeDatabase } = await import("../../dialect/kysely");
    await closeDatabase();
    await expect(Post.count()).rejects.toThrow("not configured");
  });
});
