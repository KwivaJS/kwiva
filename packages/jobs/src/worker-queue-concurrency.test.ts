// Per-queue concurrency caps inside one worker.

import { describe, expect, test } from "bun:test";

import { createMemoryQueue, defineJob, dispatch, startWorker } from "./index";

function waitFor(predicate: () => boolean, timeoutMs = 2_000): Promise<void> {
  return new Promise((resolve, reject) => {
    const started = Date.now();
    const timer = setInterval(() => {
      if (predicate()) {
        clearInterval(timer);
        resolve();
      } else if (Date.now() - started > timeoutMs) {
        clearInterval(timer);
        reject(new Error("condition not met in time"));
      }
    }, 5);
  });
}

describe("worker queue concurrency", () => {
  test("per-queue caps bound concurrent execution", async () => {
    const engine = createMemoryQueue();
    const running = { a: 0, b: 0 };
    const max = { a: 0, b: 0 };
    const Job = defineJob({
      handler: async (_input, ctx) => {
        const queue = ctx.queue === "a" ? "a" : "b";
        running[queue] += 1;
        max[queue] = Math.max(max[queue], running[queue]);
        await new Promise((resolve) => setTimeout(resolve, 30));
        running[queue] -= 1;
      },
    });
    for (let index = 0; index < 3; index += 1) {
      await dispatch(Job, undefined, { engine, queue: "a" });
      await dispatch(Job, undefined, { engine, queue: "b" });
    }
    const worker = startWorker({
      engine,
      queues: ["a", "b"],
      concurrency: 4,
      queueConcurrency: { a: 1, b: 1 },
      pollMs: 1,
    });
    await waitFor(() => worker.stats().processed === 6);
    await worker.stop();
    expect(max).toEqual({ a: 1, b: 1 });
  });
});
