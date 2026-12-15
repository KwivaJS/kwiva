// Queue health snapshot.

import { describe, expect, test } from "bun:test";

import type { DurableQueueEngine } from "./durable";
import { createMemoryQueue } from "./memory";
import { queueHealth } from "./metrics";

describe("queueHealth", () => {
  test("memory engine reports a reachable in-process backend", async () => {
    expect(await queueHealth(createMemoryQueue())).toMatchObject({
      backend: "memory",
      reachable: true,
    });
  });

  test("durable engine reports backend health without throwing", async () => {
    const base = createMemoryQueue();
    const durable: DurableQueueEngine = {
      ...base,
      start: async () => undefined,
      stop: async () => undefined,
      health: async () => false,
    };
    expect(await queueHealth(durable)).toMatchObject({
      backend: "durable",
      reachable: false,
    });

    const broken: DurableQueueEngine = {
      ...durable,
      health: async () => {
        throw new Error("down");
      },
    };
    expect(await queueHealth(broken)).toMatchObject({
      backend: "durable",
      reachable: false,
    });
  });
});
