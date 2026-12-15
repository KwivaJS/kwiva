import { describe, expect, test } from "bun:test";

import { FakeBoss } from "./fake-boss";
import { createPgBossSchedulerStore } from "./scheduler-store";
import type { DatabaseLike } from "./sql";

/** Returns scripted rows per call and records the SQL (no live database). */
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

function storeWith(db: ScriptedDb) {
  const boss = new FakeBoss();
  boss.db = db;
  return createPgBossSchedulerStore({ boss });
}

describe("pg-boss scheduler store", () => {
  test("claims a slot only when the insert returns a row", async () => {
    const db = new ScriptedDb();
    const store = storeWith(db);
    db.responses.push([], [{ task_id: "task:0" }], []);

    expect(await store.claim("task:0", 100)).toBe(true);
    expect(await store.claim("task:0", 100)).toBe(false);

    const inserts = db.calls.filter((call) =>
      call.sql.includes("INSERT INTO kwiva_scheduler_claims")
    );
    expect(inserts).toHaveLength(2);
    expect(inserts[0]?.sql).toContain("ON CONFLICT (task_id, slot) DO NOTHING");
    expect(inserts[0]?.values?.slice(0, 2)).toEqual(["task:0", 100]);
  });

  test("bootstraps the tables once per store", async () => {
    const db = new ScriptedDb();
    const store = storeWith(db);
    db.responses.push([], []);
    await store.claim("a", 1);
    await store.claim("a", 2);
    const ddl = db.calls.filter((call) =>
      call.sql.includes("CREATE TABLE IF NOT EXISTS kwiva_scheduler_claims")
    );
    expect(ddl).toHaveLength(1);
  });

  test("records and reads the last run", async () => {
    const db = new ScriptedDb();
    const store = storeWith(db);
    db.responses.push([], [], [{ at: 1234 }]);

    await store.markRun("task:0", 10, 1234);
    expect(await store.lastRun("task:0")).toBe(1234);

    const upsert = db.calls.find((call) =>
      call.sql.includes("INSERT INTO kwiva_scheduler_runs")
    );
    expect(upsert?.sql).toContain("ON CONFLICT (task_id) DO UPDATE");
    expect(upsert?.values).toEqual(["task:0", 10, 1234]);
  });

  test("locks only when the lease row is returned, and unlocks", async () => {
    const db = new ScriptedDb();
    const store = storeWith(db);
    db.responses.push([], [{ key: "k" }], []);

    expect(await store.tryLock("k", 5_000)).toBe(true);
    expect(await store.tryLock("k", 5_000)).toBe(false);
    await store.unlock("k");

    const lock = db.calls.find((call) =>
      call.sql.includes("INSERT INTO kwiva_scheduler_locks")
    );
    expect(lock?.sql).toContain("WHERE kwiva_scheduler_locks.expires_at <= $3");
    expect(lock?.values?.[0]).toBe("k");
    const unlock = db.calls.find((call) =>
      call.sql.startsWith("DELETE FROM kwiva_scheduler_locks")
    );
    expect(unlock?.values).toEqual(["k"]);
  });
});
