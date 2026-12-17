import { describe, expect, test } from "bun:test";

import { isDurableEngine } from "./durable";
import type { DurableQueueEngine } from "./durable";
import { createMemoryQueue } from "./memory";
import type { QueueEngine } from "./engine";

/** A durable engine built on top of the memory engine plus lifecycle. */
function durableMemory(): DurableQueueEngine {
  const memory = createMemoryQueue();
  return {
    ...memory,
    async start(): Promise<void> {},
    async stop(): Promise<void> {},
    async health(): Promise<boolean> {
      return true;
    },
  };
}

describe("isDurableEngine", () => {
  test("accepts the full durable surface", () => {
    const engine = durableMemory();
    expect(isDurableEngine(engine)).toBe(true);
    // A durable engine still satisfies every async queue caller.
    const base: QueueEngine = engine;
    expect(typeof base.enqueue).toBe("function");
    expect(typeof base.lease).toBe("function");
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
    const queued = await engine.enqueue({
      job: {} as never,
      input: {},
      queue: "mail",
      runAt: 0,
      attempts: 0,
      enqueuedAt: 0,
    });
    const leased = await engine.lease(["mail"], 1, 1000);
    expect(leased.map((record) => record.id)).toEqual([queued.id]);
    await engine.ack(queued.id);
    expect(await engine.has(queued.id)).toBe(false);
    await engine.fail("missing", new Error("no-op"), { retryAfterMs: 5 });
    await engine.stop();
    expect(await engine.health()).toBe(true);
  });
});
