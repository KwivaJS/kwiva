import { isDurableEngine } from "@kwivajs/jobs";
import { defineJob } from "@kwivajs/jobs";
import { describe, expect, test } from "bun:test";

import { createPgBossQueue } from "./engine";
import { FakeBoss } from "./fake-boss";

const job = defineJob({ handler: () => "done" });
const other = defineJob({ handler: () => "other" });

function record(
  overrides: Partial<
    Parameters<ReturnType<typeof createPgBossQueue>["enqueue"]>[0]
  > = {}
) {
  return {
    job,
    input: { id: 1 },
    queue: "default",
    runAt: 0,
    attempts: 0,
    enqueuedAt: 0,
    ...overrides,
  };
}

describe("pg-boss durable engine", () => {
  test("start/health/stop lifecycle and capability guard", async () => {
    const boss = new FakeBoss();
    const engine = createPgBossQueue({ boss });
    expect(isDurableEngine(engine)).toBe(true);
    expect(await engine.health()).toBe(false);
    await engine.start();
    expect(boss.queues).toEqual(["default"]);
    expect(await engine.health()).toBe(true);
    boss.healthValue = false;
    expect(await engine.health()).toBe(false);
    boss.healthValue = true;
    await engine.stop();
    expect(await engine.health()).toBe(false);
  });

  test("backend I/O errors surface through durable operations", async () => {
    const boss = new FakeBoss();
    const engine = createPgBossQueue({ boss });
    boss.errors.set("start", new Error("connect failed"));
    await expect(engine.start()).rejects.toThrow("connect failed");
    boss.errors.delete("start");
    await engine.start();

    await expect(engine.lease(["default"], 1, 100)).rejects.toThrow(
      "job registry"
    );

    const queued = await engine.enqueue(record());
    boss.errors.set("complete", new Error("ack failed"));
    await expect(engine.ack(queued.id)).rejects.toThrow("ack failed");
    boss.errors.delete("complete");
    boss.errors.set("fail", new Error("fail failed"));
    await expect(engine.fail(queued.id, "boom")).rejects.toThrow("fail failed");
    boss.errors.delete("fail");
    boss.errors.set("findJobs", new Error("query failed"));
    await expect(engine.size()).rejects.toThrow("query failed");
    boss.errors.delete("findJobs");
    boss.errors.set("health", new Error("probe failed"));
    await expect(engine.health()).rejects.toThrow("probe failed");
  });

  test("a null insert id is an error, not a phantom record", async () => {
    const boss = new FakeBoss();
    const engine = createPgBossQueue({ boss });
    boss.insert = async () => null;
    await expect(engine.enqueue(record())).rejects.toThrow("no id");
    expect(await engine.has("anything")).toBe(false);
  });

  test("a duplicate unique insert returns the existing record", async () => {
    const boss = new FakeBoss();
    const engine = createPgBossQueue({ boss, jobs: { sendEmail: job } });
    const first = await engine.enqueue(record({ uniqueKey: "dup" }));
    boss.insert = async () => null;
    const second = await engine.enqueue(record({ uniqueKey: "dup" }));
    expect(second.id).toBe(first.id);
  });

  test("lease validates the whole batch before registering handles", async () => {
    const boss = new FakeBoss();
    const seeder = createPgBossQueue({ boss, jobs: { sendEmail: job, other } });
    await seeder.enqueue(record({ id: "good-id" }));
    await seeder.enqueue(record({ id: "other-id", job: other }));

    const engine = createPgBossQueue({ boss, jobs: { sendEmail: job } });
    await expect(engine.lease(["default"], 2, 100)).rejects.toThrow(
      "no registered job"
    );
    // Neither fetched job got a routing handle (so neither can be settled).
    expect(await engine.heartbeat("good-id", 100)).toBe(false);
    expect(boss.touched).toEqual([]);
  });

  test("fail with a retry delay reschedules and requeues the job", async () => {
    const boss = new FakeBoss();
    const engine = createPgBossQueue({ boss, jobs: { sendEmail: job } });
    const queued = await engine.enqueue(record({ id: "job-1" }));
    await engine.lease(["default"], 1, 100);
    await engine.fail(queued.id, new Error("retry me"), {
      retryAfterMs: 500,
    });
    expect(boss.failed).toEqual([{ id: "job-1", data: "Error: retry me" }]);
    expect(boss.retried).toEqual(["job-1"]);
    const stored = boss.stored.get("job-1");
    expect(stored?.startAfter.getTime()).toBeGreaterThanOrEqual(
      Date.now() + 400
    );
    expect((stored?.data as { attempts: number }).attempts).toBe(1);
  });

  test("stop releases routing handles", async () => {
    const boss = new FakeBoss();
    const engine = createPgBossQueue({ boss, jobs: { sendEmail: job } });
    const queued = await engine.enqueue(record());
    await engine.lease(["default"], 1, 100);
    await engine.stop();
    expect(await engine.heartbeat(queued.id, 100)).toBe(false);
  });

  test("health falls back to the database probe without boss.health", async () => {
    const boss = new FakeBoss();
    const engine = createPgBossQueue({ boss });
    await engine.start();
    boss.db = { executeSql: async () => ({ rows: [] }) };
    (boss as { health?: unknown }).health = undefined;
    expect(await engine.health()).toBe(true);
    boss.db = {
      executeSql: async () => {
        throw new Error("db down");
      },
    };
    await expect(engine.health()).rejects.toThrow("db down");
  });

  test("heartbeat succeeds without pg-boss touch support", async () => {
    const boss = new FakeBoss();
    const engine = createPgBossQueue({ boss, jobs: { sendEmail: job } });
    const queued = await engine.enqueue(record());
    await engine.lease(["default"], 1, 100);
    (boss as { touch?: unknown }).touch = undefined;
    expect(await engine.heartbeat(queued.id, 100)).toBe(true);
  });
});
