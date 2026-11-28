import { describe, expect, test } from "bun:test";

import { isDurableEngine } from "./durable";
import type { DurableQueueEngine } from "./durable";
import { createMemoryQueue } from "./engine";
import type { QueueEngine } from "./engine";

/** A durable engine built on top of the synchronous memory engine. */
function durableMemory(): DurableQueueEngine {
  const memory = createMemoryQueue();
  return {
    ...memory,
    async start(): Promise<void> {},
    async stop(): Promise<void> {},
    async health(): Promise<boolean> {
      return true;
    },
    async lease(queue: string, limit: number) {
      return memory.due(Date.now(), queue).slice(0, limit);
    },
    async complete(id: string): Promise<void> {
      memory.ack(id);
    },
    async retry(): Promise<void> {},
    async fail(id: string, error: unknown): Promise<void> {
      memory.fail(id, error);
    },
    async release(): Promise<void> {},
  };
}

describe("isDurableEngine", () => {
  test("accepts the full durable surface", () => {
    const engine = durableMemory();
    expect(isDurableEngine(engine)).toBe(true);
    // A durable engine still satisfies every synchronous caller.
    const legacy: QueueEngine = engine;
    expect(typeof legacy.enqueue).toBe("function");
  });

  test("rejects non-durable and partial values", () => {
    expect(isDurableEngine(createMemoryQueue())).toBe(false);
    expect(isDurableEngine({ ...durableMemory(), lease: undefined })).toBe(
      false
    );
    expect(isDurableEngine({ start: () => {} })).toBe(false);
    expect(isDurableEngine(null)).toBe(false);
    expect(isDurableEngine("engine")).toBe(false);
  });
});

describe("durable contract", () => {
  test("lifecycle and claim operations are awaitable", async () => {
    const engine = durableMemory();
    expect(await engine.health()).toBe(true);
    await engine.start();
    const queued = engine.enqueue({
      job: {} as never,
      input: {},
      queue: "mail",
      runAt: 0,
      attempts: 0,
      enqueuedAt: 0,
    });
    const leased = await engine.lease("mail", 1, 1000);
    expect(leased.map((record) => record.id)).toEqual([queued.id]);
    await engine.complete(queued.id);
    expect(engine.has(queued.id)).toBe(false);
    await engine.retry("missing", 5);
    await engine.release("missing");
    await engine.stop();
    expect(await engine.health()).toBe(true);
  });
});
