import { describe, expect, test } from "bun:test";

import { FakeBoss } from "./fake-boss";
import type { DatabaseLike } from "./sql";
import { createPgBossThrottleStore } from "./throttle-store";

class ScriptedDb implements DatabaseLike {
  readonly calls: Array<{ sql: string; values?: unknown[] }> = [];
  readonly responses: unknown[][] = [];
  async executeSql<T = Record<string, unknown>>(
    sql: string,
    values?: unknown[]
  ): Promise<{ rows: T[] }> {
    this.calls.push({ sql, values });
    return { rows: (this.responses.shift() ?? []) as T[] };
  }
}

describe("pg-boss throttle store", () => {
  test("updates the window atomically and returns the counter", async () => {
    const db = new ScriptedDb();
    const boss = new FakeBoss();
    boss.db = db;
    const store = createPgBossThrottleStore({ boss });
    db.responses.push([], [{ count: 2, reset_at: 5_000 }]);

    const result = await store.hit("throttle:api", 1_000, 4_000);

    expect(result).toEqual({ count: 2, resetAt: 5_000 });
    const hit = db.calls.find((call) =>
      call.sql.includes("INSERT INTO kwiva_throttle_windows")
    );
    expect(hit?.sql).toContain("ON CONFLICT (key) DO UPDATE");
    expect(hit?.values).toEqual(["throttle:api", 5_000, 4_000]);
  });

  test("throws when the database returns no row", async () => {
    const db = new ScriptedDb();
    const boss = new FakeBoss();
    boss.db = db;
    const store = createPgBossThrottleStore({ boss });
    db.responses.push([], []);
    await expect(store.hit("k", 1_000, 0)).rejects.toThrow(
      "throttle store returned no row"
    );
  });
});
