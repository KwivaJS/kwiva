import { defineJob } from "@kwivajs/jobs";
import { describe, expect, test } from "bun:test";

import type { PgBossLike } from "./engine";
import { FakeBoss } from "./fake-boss";
import { createPgBossFailedRegistry } from "./failed-registry";
import { createPgBossOutboxStore } from "./outbox";
import type { DatabaseLike } from "./sql";

/** Records SQL and returns scripted rows (no live database in unit runs). */
class ScriptedDb implements DatabaseLike {
  readonly calls: Array<{ sql: string; values?: unknown[] }> = [];
  rows: unknown[] = [];
  async executeSql<T = Record<string, unknown>>(
    sql: string,
    values?: unknown[]
  ): Promise<{ rows: T[] }> {
    this.calls.push({ sql, values });
    return { rows: this.rows as T[] };
  }
}

const job = defineJob({ handler: () => "done" });

function bossWith(db: ScriptedDb): FakeBoss {
  const boss = new FakeBoss();
  boss.db = db;
  return boss;
}

describe("pg-boss outbox driver", () => {
  test("appends rows with the job registry key", async () => {
    const db = new ScriptedDb();
    const store = createPgBossOutboxStore({
      boss: bossWith(db),
      jobs: { sendEmail: job },
    });
    await store.append({
      id: "o1",
      job,
      input: { id: 1 },
      queue: "default",
      runAt: 5,
      priority: 2,
      enqueuedAt: 1,
    });
    expect(db.calls[0]?.sql).toContain(
      "CREATE TABLE IF NOT EXISTS kwiva_job_outbox"
    );
    expect(db.calls[1]?.sql).toContain("INSERT INTO kwiva_job_outbox");
    expect(db.calls[1]?.values).toEqual([
      "o1",
      "sendEmail",
      '{"id":1}',
      true,
      "default",
      5,
      2,
      1,
    ]);
  });

  test("lists and decodes pending rows, honoring the limit", async () => {
    const db = new ScriptedDb();
    const store = createPgBossOutboxStore({
      boss: bossWith(db),
      jobs: { sendEmail: job },
    });
    db.rows = [
      {
        id: "o1",
        job_key: "sendEmail",
        input: '{"id":1}',
        has_input: true,
        queue: "default",
        run_at: 5,
        priority: 2,
        enqueued_at: 1,
      },
    ];
    const [row] = await store.pending(10);
    expect(row).toEqual({
      id: "o1",
      job,
      input: { id: 1 },
      queue: "default",
      runAt: 5,
      priority: 2,
      enqueuedAt: 1,
    });
    expect(db.calls.at(-1)?.sql).toContain("LIMIT 10");
  });

  test("keeps undefined input distinct and removes by id", async () => {
    const db = new ScriptedDb();
    const store = createPgBossOutboxStore({
      boss: bossWith(db),
      jobs: { sendEmail: job },
    });
    db.rows = [
      {
        id: "o2",
        job_key: "sendEmail",
        input: null,
        has_input: false,
        queue: "default",
        run_at: 0,
        priority: 0,
        enqueued_at: 0,
      },
    ];
    expect((await store.pending())[0]?.input).toBeUndefined();
    await store.remove("o2");
    expect(db.calls.at(-1)).toMatchObject({
      sql: "DELETE FROM kwiva_job_outbox WHERE id = $1",
      values: ["o2"],
    });
  });

  test("rejects unknown job keys and a missing database handle", async () => {
    const db = new ScriptedDb();
    const store = createPgBossOutboxStore({
      boss: bossWith(db),
      jobs: { sendEmail: job },
    });
    db.rows = [
      {
        id: "x",
        job_key: "missing",
        input: null,
        has_input: false,
        queue: "default",
        run_at: 0,
        priority: 0,
        enqueued_at: 0,
      },
    ];
    await expect(store.pending()).rejects.toThrow("no registered job");
    const noDb = createPgBossOutboxStore({
      boss: { getDb: undefined } as unknown as PgBossLike,
      jobs: {},
    });
    await expect(noDb.pending()).rejects.toThrow("pg-boss database handle");
  });
});

describe("pg-boss failed registry driver", () => {
  const failure = {
    id: "f1",
    queue: "default",
    attempts: 2,
    input: { id: 1 },
    job,
    error: "boom",
    errorCode: "INTERNAL",
    failedAt: 1000,
  };

  test("records terminal failures as rows", async () => {
    const db = new ScriptedDb();
    const registry = createPgBossFailedRegistry({
      boss: bossWith(db),
      jobs: { sendEmail: job },
    });
    expect(await registry.record(failure)).toBe(failure);
    expect(db.calls[1]?.sql).toContain("INSERT INTO kwiva_failed_jobs");
    expect(db.calls[1]?.values).toEqual([
      "f1",
      "default",
      2,
      '{"id":1}',
      true,
      "sendEmail",
      "boom",
      "INTERNAL",
      1000,
    ]);
  });

  test("lists, removes, prunes and clears", async () => {
    const db = new ScriptedDb();
    const registry = createPgBossFailedRegistry({
      boss: bossWith(db),
      jobs: { sendEmail: job },
    });
    const row = {
      id: "f1",
      queue: "default",
      attempts: 2,
      input: '{"id":1}',
      has_input: true,
      job_key: "sendEmail",
      error: "boom",
      error_code: null,
      failed_at: 1000,
    };
    db.rows = [row];
    expect(await registry.list()).toEqual([
      {
        id: "f1",
        queue: "default",
        attempts: 2,
        input: { id: 1 },
        job,
        error: "boom",
        failedAt: 1000,
      },
    ]);
    db.rows = [row];
    expect((await registry.remove("f1"))?.id).toBe("f1");
    expect(db.calls.at(-1)?.values).toEqual(["f1"]);
    db.rows = [{ seq: "1" }, { seq: "2" }];
    expect(await registry.prune(1_000, 5_000)).toBe(2);
    expect(db.calls.at(-1)?.values).toEqual([4_000]);
    await registry.clear();
    expect(db.calls.at(-1)?.sql).toBe("DELETE FROM kwiva_failed_jobs");
  });

  test("rejects unregistered job definitions", async () => {
    const db = new ScriptedDb();
    const registry = createPgBossFailedRegistry({ boss: bossWith(db) });
    await expect(registry.record(failure)).rejects.toThrow(
      "not in the registry"
    );
  });
});
