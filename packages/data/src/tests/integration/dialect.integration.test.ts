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
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { sql } from "kysely";

import { getDb, transaction } from "../../dialect/db";
import { createPgliteDb } from "../../dialect/pglite";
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

  test("afterCommit hooks flush on commit and drop on rollback", async () => {
    const { currentTransactionId, onTransactionCommit, onTransactionRollback } =
      await import("@kwiva/core");
    const committed: string[] = [];
    const rolledBack: string[] = [];
    // No ambient transaction: commit hooks run immediately.
    expect(currentTransactionId()).toBeUndefined();
    onTransactionCommit(() => {
      committed.push("immediate");
    });
    expect(committed).toEqual(["immediate"]);

    await transaction(async () => {
      expect(typeof currentTransactionId()).toBe("string");
      onTransactionCommit(() => {
        committed.push("on-commit");
      });
      onTransactionRollback(() => {
        rolledBack.push("on-rollback");
      });
      await Post.create({ title: "Committed" } as never);
    });
    expect(committed).toEqual(["immediate", "on-commit"]);
    expect(rolledBack).toEqual([]);
    expect(await Post.where((f) => f.title, "Committed").count()).toBe(1);

    await transaction(async () => {
      onTransactionCommit(() => {
        committed.push("dropped");
      });
      onTransactionRollback(() => {
        rolledBack.push("rolled-back");
      });
      await Post.create({ title: "RolledBack" } as never);
      throw new Error("rollback outer");
    }).catch(() => undefined);
    expect(committed).toEqual(["immediate", "on-commit"]);
    expect(rolledBack).toEqual(["rolled-back"]);
    expect(await Post.where((f) => f.title, "RolledBack").count()).toBe(0);
  });

  test("not-null violation maps to VALIDATION", async () => {
    // Explicit null title flows through the model to the NOT NULL column.
    await expect(Post.create({ title: null } as never)).rejects.toMatchObject({
      code: "VALIDATION",
    });
  });

  // Boot two file-backed PGLite instances in one test; under a loaded
  // workspace loop the pair can exceed Bun's 5s default test timeout.
  test("persists to a nested dataDir whose parents do not exist, then reopens", async () => {
    const root = mkdtempSync(join(tmpdir(), "kwiva-pglite-"));
    // `var/` does not exist yet: PGLite's NodeFS only mkdirs the leaf.
    const dataDir = join(root, "var", "pgdata");
    try {
      const first = createPgliteDb({ dataDir });
      await sql`create table persisted (id int primary key)`.execute(first);
      await sql`insert into persisted (id) values (1)`.execute(first);
      await first.destroy();

      const second = createPgliteDb({ dataDir });
      const result = await sql<{
        id: number;
      }>`select id from persisted`.execute(second);
      await second.destroy();

      expect(result.rows).toEqual([{ id: 1 }]);
      expect(existsSync(dataDir)).toBe(true);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  }, 30000);

  test("unconfigured database throws a helpful error", async () => {
    const { closeDatabase } = await import("../../dialect/kysely");
    await closeDatabase();
    await expect(Post.count()).rejects.toThrow("not configured");
  });
});
