import { defineJob, isDurableEngine } from "@kwiva/jobs";
import { describe, expect, test } from "bun:test";

import { definePgBossQueue } from "./engine";
import type { PgBossLike } from "./engine";

type Op =
  "start" | "send" | "fetch" | "complete" | "fail" | "deleteJob" | "health";

interface SentJob {
  readonly queue: string;
  readonly data: object;
  readonly startAfter?: Date;
  readonly priority?: number;
}

class FakeBoss implements PgBossLike {
  readonly queues: string[] = [];
  readonly sent: SentJob[] = [];
  readonly stored = new Map<string, { queue: string; data: object }>();
  readonly completed: string[] = [];
  readonly failed: Array<{ id: string; data: unknown }> = [];
  readonly deleted: string[] = [];
  readonly fetches: Array<{
    queue: string;
    options?: { batchSize?: number; lockMs?: number };
  }> = [];
  readonly errors = new Map<Op, Error>();
  healthy = true;
  private sequence = 0;

  private async gate(op: Op): Promise<void> {
    const error = this.errors.get(op);
    if (error !== undefined) throw error;
  }

  async start(): Promise<void> {
    await this.gate("start");
  }
  async stop(): Promise<void> {}
  async createQueue(name: string): Promise<void> {
    this.queues.push(name);
  }
  async send(
    name: string,
    data: object,
    options?: { startAfter?: Date; priority?: number }
  ): Promise<string | null> {
    await this.gate("send");
    const id = `boss-${(this.sequence += 1)}`;
    this.sent.push({
      queue: name,
      data,
      ...(options?.startAfter === undefined
        ? {}
        : { startAfter: options.startAfter }),
      ...(options?.priority === undefined
        ? {}
        : { priority: options.priority }),
    });
    this.stored.set(id, { queue: name, data });
    return id;
  }
  async fetch(
    name: string,
    options?: { batchSize?: number; lockMs?: number }
  ): Promise<Array<{ id: string; data: unknown }>> {
    await this.gate("fetch");
    this.fetches.push({ queue: name, options });
    return [...this.stored.entries()]
      .filter(([, value]) => value.queue === name)
      .slice(0, options?.batchSize ?? 50)
      .map(([id, value]) => ({ id, data: value.data }));
  }
  async complete(_name: string, id: string): Promise<void> {
    await this.gate("complete");
    this.completed.push(id);
    this.stored.delete(id);
  }
  async fail(_name: string, id: string, data?: unknown): Promise<void> {
    await this.gate("fail");
    this.failed.push({ id, data });
    this.stored.delete(id);
  }
  async deleteJob(_name: string, id: string): Promise<void> {
    await this.gate("deleteJob");
    this.deleted.push(id);
    this.stored.delete(id);
  }
  async health(): Promise<boolean> {
    await this.gate("health");
    return this.healthy;
  }
}

const tick = (): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, 0));

const job = defineJob({ handler: () => "done" });

function record(
  overrides: Record<string, unknown> = {}
): Parameters<ReturnType<typeof definePgBossQueue>["enqueue"]>[0] {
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
    const engine = definePgBossQueue({ boss });
    expect(isDurableEngine(engine)).toBe(true);
    expect(await engine.health()).toBe(false);
    await engine.start();
    expect(boss.queues).toEqual(["default"]);
    expect(await engine.health()).toBe(true);
    boss.healthy = false;
    expect(await engine.health()).toBe(false);
    boss.healthy = true;
    await engine.stop();
    expect(await engine.health()).toBe(false);
  });

  test("completion awaits the enqueue write before acking", async () => {
    const boss = new FakeBoss();
    const engine = definePgBossQueue({ boss });
    const queued = engine.enqueue(record());
    await engine.complete(queued.id);
    expect(boss.completed).toEqual(["boss-1"]);
    expect(engine.has(queued.id)).toBe(false);
    expect(engine.size()).toBe(0);
  });

  test("lease claims up to the limit with the requested lease duration", async () => {
    const boss = new FakeBoss();
    const engine = definePgBossQueue({ boss, jobs: { sendEmail: job } });
    await engine.start();
    engine.enqueue(record({ queue: "mail" }));
    engine.enqueue(record({ queue: "mail" }));
    await tick();

    const leased = await engine.lease("mail", 1, 250);
    expect(leased.length).toBe(1);
    expect(leased[0]?.job).toBe(job);
    expect(boss.fetches[0]?.options).toEqual({ batchSize: 1, lockMs: 250 });
    await engine.complete(leased[0]?.id ?? "");
    expect(boss.completed).toEqual(["boss-1"]);
  });

  test("requeue: retry delays and release re-publishes immediately", async () => {
    const boss = new FakeBoss();
    const engine = definePgBossQueue({ boss });
    const queued = engine.enqueue(record());
    await tick();

    await engine.retry(queued.id, 500);
    expect(boss.deleted).toEqual(["boss-1"]);
    expect(boss.sent.length).toBe(2);
    expect(boss.sent[1]?.startAfter?.getTime()).toBeGreaterThanOrEqual(
      Date.now() + 400
    );
    const retried = engine.pending()[0];
    expect(retried?.id).toBe(queued.id);
    expect(retried?.attempts).toBe(1);
    expect(engine.has(queued.id)).toBe(true);

    await engine.release(queued.id);
    expect(boss.deleted.length).toBe(2);
    expect(boss.sent.length).toBe(3);
    expect(engine.pending()[0]?.attempts).toBe(2);
  });

  test("failure is awaited and carries the error to pg-boss", async () => {
    const boss = new FakeBoss();
    const engine = definePgBossQueue({ boss });
    const queued = engine.enqueue(record());
    await engine.fail(queued.id, new Error("boom"));
    expect(boss.failed).toEqual([{ id: "boss-1", data: "Error: boom" }]);
    expect(engine.has(queued.id)).toBe(false);
  });

  test("backend I/O errors surface through durable operations", async () => {
    const boss = new FakeBoss();
    const engine = definePgBossQueue({ boss });
    boss.errors.set("start", new Error("connect failed"));
    await expect(engine.start()).rejects.toThrow("connect failed");
    boss.errors.delete("start");
    await engine.start();

    await expect(engine.lease("default", 1, 100)).rejects.toThrow(
      "job registry"
    );

    const queued = engine.enqueue(record());
    boss.errors.set("complete", new Error("ack failed"));
    await expect(engine.complete(queued.id)).rejects.toThrow("ack failed");
    boss.errors.delete("complete");
    boss.errors.set("fail", new Error("fail failed"));
    await expect(engine.fail(queued.id, "boom")).rejects.toThrow("fail failed");
    boss.errors.delete("fail");
    boss.errors.set("deleteJob", new Error("delete failed"));
    await expect(engine.retry(queued.id, 10)).rejects.toThrow("delete failed");
    boss.errors.delete("deleteJob");
    boss.errors.set("health", new Error("probe failed"));
    await expect(engine.health()).rejects.toThrow("probe failed");
  });

  test("enqueue write failures surface when settling", async () => {
    const boss = new FakeBoss();
    const engine = definePgBossQueue({ boss });
    boss.errors.set("send", new Error("send failed"));
    const queued = engine.enqueue(record());
    await expect(engine.complete(queued.id)).rejects.toThrow("send failed");
  });
});
