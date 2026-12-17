import { defineJob, getDefaultEngine } from "@kwivajs/jobs";
import { describe, expect, test } from "bun:test";

import { createPgBossQueue } from "./engine";
import { FakeBoss } from "./fake-boss";
import { installPgBossQueue } from "./index";

const job = defineJob({ handler: () => "done" });

const tick = (): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, 0));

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

describe("createPgBossQueue", () => {
  test("persists enqueue through insert and settles through pg-boss", async () => {
    const boss = new FakeBoss();
    const engine = createPgBossQueue({ boss, jobs: { sendEmail: job } });
    await engine.start();
    expect(boss.started).toBe(true);
    expect(boss.queues).toEqual(["default"]);

    const queued = await engine.enqueue(record());
    expect(boss.inserted[0]?.jobs[0]?.id).toBe(queued.id);
    expect(await engine.size()).toBe(1);
    expect(await engine.has(queued.id)).toBe(true);
    expect(await engine.due(1)).toEqual([queued]);

    await engine.ack(queued.id);
    expect(await engine.size()).toBe(0);
    expect(boss.completed).toEqual([queued.id]);
    await engine.stop();
    expect(boss.stopped).toBe(false);
  });

  test("lease rebuilds records using the stable job registry", async () => {
    const boss = new FakeBoss();
    const first = createPgBossQueue({ boss, jobs: { sendEmail: job } });
    await first.enqueue(record({ uniqueKey: "k1", priority: 3 }));

    const rebuilt = createPgBossQueue({ boss, jobs: { sendEmail: job } });
    const leased = await rebuilt.lease(["default"], 5, 250);
    expect(leased.length).toBe(1);
    expect(leased[0]?.job).toBe(job);
    expect(leased[0]?.priority).toBe(3);
    expect(leased[0]?.uniqueKey).toBe("k1");
    expect(leased[0]?.leaseExpiresAt).toBeGreaterThan(0);
    expect(boss.fetchCalls[0]?.options).toEqual({ batchSize: 5, lockMs: 250 });
  });

  test("forwards terminal failures to pg-boss", async () => {
    const boss = new FakeBoss();
    const engine = createPgBossQueue({ boss });
    const queued = await engine.enqueue(record());
    await engine.fail(queued.id, new Error("boom"));
    expect(boss.failed).toEqual([{ id: queued.id, data: "Error: boom" }]);
    expect(await engine.has(queued.id)).toBe(false);
  });

  test("heartbeat touches the active job and reports a lost lease", async () => {
    const boss = new FakeBoss();
    const engine = createPgBossQueue({ boss, jobs: { sendEmail: job } });
    const queued = await engine.enqueue(record());
    await engine.lease(["default"], 1, 100);
    expect(await engine.heartbeat(queued.id, 100)).toBe(true);
    expect(boss.touched).toEqual([queued.id]);
    await engine.ack(queued.id);
    expect(await engine.heartbeat(queued.id, 100)).toBe(false);
  });

  test("has ignores settled job states", async () => {
    const boss = new FakeBoss();
    const writer = createPgBossQueue({ boss });
    const queued = await writer.enqueue(record());
    const reader = createPgBossQueue({ boss });
    expect(await reader.has(queued.id)).toBe(true);
    const stored = boss.stored.get(queued.id);
    if (stored !== undefined) stored.state = "completed";
    expect(await reader.has(queued.id)).toBe(false);
  });

  test("clear removes every configured queue's jobs", async () => {
    const boss = new FakeBoss();
    const engine = createPgBossQueue({ boss, queues: ["default", "mail"] });
    await engine.enqueue(record());
    await engine.enqueue(record({ queue: "mail" }));
    await engine.clear();
    expect(await engine.size()).toBe(0);
    expect(boss.stored.size).toBe(0);
  });

  test("install starts the engine and restores the previous one", async () => {
    const boss = new FakeBoss();
    const previous = getDefaultEngine();
    const dispose = installPgBossQueue({ boss });
    try {
      await tick();
      expect(boss.started).toBe(true);
      expect(boss.queues).toEqual(["default"]);
    } finally {
      await dispose();
    }
    expect(getDefaultEngine()).toBe(previous);
  });
});
