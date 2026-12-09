import { defineJob, getDefaultEngine } from "@kwiva/jobs";
import { describe, expect, test } from "bun:test";

import { createPgBossQueue } from "./engine";
import type { PgBossLike } from "./engine";
import { installPgBossQueue } from "./index";

class FakeBoss implements PgBossLike {
  readonly queues: string[] = [];
  readonly completed: string[] = [];
  readonly failed: string[] = [];
  readonly deleted: string[] = [];
  readonly stored = new Map<string, object>();
  started = false;
  stopped = false;
  private sequence = 0;

  async start(): Promise<void> {
    this.started = true;
  }
  async stop(): Promise<void> {
    this.stopped = true;
  }
  async createQueue(name: string): Promise<void> {
    this.queues.push(name);
  }
  async send(_name: string, data: object): Promise<string | null> {
    const id = `boss-${(this.sequence += 1)}`;
    this.stored.set(id, data);
    return id;
  }
  async fetch(
    _name: string,
    options?: { batchSize?: number }
  ): Promise<Array<{ id: string; data: unknown }>> {
    return [...this.stored.entries()]
      .slice(0, options?.batchSize ?? 50)
      .map(([id, data]) => ({ id, data }));
  }
  async complete(_name: string, id: string): Promise<void> {
    this.completed.push(id);
    this.stored.delete(id);
  }
  async fail(_name: string, id: string): Promise<void> {
    this.failed.push(id);
    this.stored.delete(id);
  }
  async deleteJob(_name: string, id: string): Promise<void> {
    this.deleted.push(id);
    this.stored.delete(id);
  }
}

const tick = (): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, 0));

const job = defineJob({ handler: () => "done" });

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
  test("mirrors enqueue synchronously and settles through pg-boss", async () => {
    const boss = new FakeBoss();
    const engine = createPgBossQueue({ boss });
    await engine.start();
    expect(boss.started).toBe(true);
    expect(boss.queues).toEqual(["default"]);

    const queued = engine.enqueue(record());
    expect(engine.size()).toBe(1);
    expect(engine.has(queued.id)).toBe(true);
    expect(engine.due(1)).toEqual([queued]);
    await tick();

    engine.ack(queued.id);
    await tick();
    expect(engine.size()).toBe(0);
    expect(boss.completed.length).toBe(1);
    await engine.stop();
    expect(boss.stopped).toBe(false);
  });

  test("hydrates locked jobs using the stable job registry", async () => {
    const boss = new FakeBoss();
    const first = createPgBossQueue({ boss, jobs: { sendEmail: job } });
    first.enqueue(record({ uniqueKey: "k1", priority: 3 }));
    await tick();

    const rebuilt = createPgBossQueue({ boss, jobs: { sendEmail: job } });
    await rebuilt.hydrate();
    const [restored] = rebuilt.pending();
    expect(restored?.job).toBe(job);
    expect(restored?.priority).toBe(3);
    expect(restored?.uniqueKey).toBe("k1");
    expect(rebuilt.due(1).length).toBe(1);
  });

  test("forwards terminal failures to pg-boss", async () => {
    const boss = new FakeBoss();
    const engine = createPgBossQueue({ boss });
    const queued = engine.enqueue(record());
    await tick();
    engine.fail(queued.id, new Error("boom"));
    await tick();
    expect(boss.failed.length).toBe(1);
    expect(engine.has(queued.id)).toBe(false);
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
