// Worker upgrades (maxJobs, idle backoff, stopWhenEmpty), failed retry,
// queue metrics.

import { afterEach, describe, expect, test } from "bun:test";

import { clearJobEvents } from "./events";
import { defineJob } from "./job";
import { dispatch } from "./job";
import { clearFailed, failedJobs, retryAllFailed, retryFailed } from "./failed";
import { queueMetrics } from "./queue";
import {
  createJobCipher,
  createMemoryQueue,
  decryptJobInput,
  isEncryptedJobInput,
  resetDefaultEngine,
  setDefaultEngine,
  setJobCipher,
} from "./queue";
import { startWorker } from "./worker";

afterEach(() => {
  resetDefaultEngine();
  clearFailed();
  clearJobEvents();
  setJobCipher(undefined);
});

const sleep = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms));

describe("maxJobs", () => {
  test("stops scheduling after maxJobs terminal outcomes", async () => {
    const engine = createMemoryQueue();
    setDefaultEngine(engine);
    const job = defineJob({ handler: async () => "ok" });
    for (let n = 0; n < 5; n += 1) {
      await dispatch(job, n, { engine });
    }
    // Concurrency 1 keeps scheduling strictly sequential: exactly maxJobs
    // outcomes, the rest stay pending.
    const worker = startWorker({
      engine,
      pollMs: 1,
      maxJobs: 2,
      concurrency: 1,
    });
    const deadline = Date.now() + 2_000;
    while (worker.stats().processed < 2 && Date.now() < deadline) {
      await sleep(5);
    }
    await worker.stop();
    expect(worker.stats().processed).toBe(2);
    expect(await engine.size()).toBe(3);
  });

  test("rejects invalid maxJobs and maxPollMs", () => {
    expect(() => startWorker({ maxJobs: 0 })).toThrow(TypeError);
    expect(() => startWorker({ pollMs: 10, maxPollMs: 5 })).toThrow(TypeError);
  });
});

describe("stopWhenEmpty", () => {
  test("drains the queue then halts", async () => {
    const engine = createMemoryQueue();
    setDefaultEngine(engine);
    const job = defineJob({ handler: async () => "ok" });
    await dispatch(job, 1, { engine });
    await dispatch(job, 2, { engine });
    const worker = startWorker({ engine, pollMs: 1 });
    worker.stopWhenEmpty();
    const deadline = Date.now() + 2_000;
    while (
      ((await engine.size()) > 0 || worker.stats().inFlight > 0) &&
      Date.now() < deadline
    ) {
      await sleep(5);
    }
    expect(await engine.size()).toBe(0);
    // Let quiescence polls latch (1ms cadence), then prove the halt:
    // later dispatches sit unprocessed.
    await sleep(30);
    await dispatch(job, 3, { engine });
    await sleep(20);
    expect(await engine.size()).toBe(1);
    expect(worker.stats().processed).toBe(2);
    await worker.stop();
  });
});

describe("idle backoff", () => {
  test("workers with a backoff cap still drain eventually", async () => {
    const engine = createMemoryQueue();
    setDefaultEngine(engine);
    const worker = startWorker({ engine, pollMs: 1, maxPollMs: 50 });
    const job = defineJob({ handler: async () => "ok" });
    await dispatch(job, 1, { engine });
    const deadline = Date.now() + 2_000;
    while ((await engine.size()) > 0 && Date.now() < deadline) {
      await sleep(5);
    }
    expect(await engine.size()).toBe(0);
    await worker.stop();
  });
});

describe("retryFailed", () => {
  async function failOne(engine: ReturnType<typeof createMemoryQueue>) {
    const job = defineJob({
      handler: async () => {
        throw new Error("always");
      },
    });
    await dispatch(job, "input-1", { engine });
    const worker = startWorker({
      engine,
      pollMs: 1,
      sleeper: async () => undefined,
    });
    await worker.stop();
    return job;
  }

  test("re-enqueues with a fresh budget, preserving queue + input", async () => {
    const engine = createMemoryQueue();
    setDefaultEngine(engine);
    await failOne(engine);
    expect(failedJobs().length).toBe(1);
    const failed = failedJobs()[0];
    expect(failed?.job).toBeDefined();
    const id = await retryFailed(failed?.id ?? "", { engine });
    expect(typeof id).toBe("string");
    expect(failedJobs().length).toBe(0);
    expect(await engine.has(id ?? "")).toBe(true);
    const [record] = engine.pending();
    expect(record?.queue).toBe("default");
    expect(record?.input).toBe("input-1");
  });

  test("unknown ids and jobless records return null", async () => {
    expect(await retryFailed("missing")).toBeNull();
    const { recordFailed } = await import("./failed");
    recordFailed({
      id: "hand",
      queue: "default",
      attempts: 1,
      input: null,
      error: "manual",
      failedAt: Date.now(),
    });
    expect(await retryFailed("hand")).toBeNull();
    expect(failedJobs().length).toBe(1);
  });

  test("retryAllFailed retries every retryable record", async () => {
    const engine = createMemoryQueue();
    setDefaultEngine(engine);
    await failOne(engine);
    await failOne(engine);
    expect(failedJobs().length).toBe(2);
    const ids = await retryAllFailed({ engine });
    expect(ids.length).toBe(2);
    expect(failedJobs().length).toBe(0);
    expect(await engine.size()).toBe(2);
  });

  test("keeps the failed record when re-dispatch fails", async () => {
    const engine = createMemoryQueue();
    setDefaultEngine(engine);
    await failOne(engine);
    const failed = failedJobs()[0];
    const broken = {
      ...engine,
      enqueue: (): never => {
        throw new Error("enqueue down");
      },
    };
    await expect(
      retryFailed(failed?.id ?? "", { engine: broken })
    ).rejects.toThrow("enqueue down");
    expect(failedJobs().length).toBe(1);
  });

  test("decrypts an encrypted input before re-dispatch", async () => {
    setJobCipher(createJobCipher("test-secret"));
    const engine = createMemoryQueue();
    setDefaultEngine(engine);
    const job = defineJob({
      encrypted: true,
      handler: async () => {
        throw new Error("always");
      },
    });
    await dispatch(job, "secret-input", { engine });
    const worker = startWorker({
      engine,
      pollMs: 1,
      sleeper: async () => undefined,
    });
    await worker.stop();
    const failed = failedJobs()[0];
    expect(isEncryptedJobInput(failed?.input)).toBe(true);
    const id = await retryFailed(failed?.id ?? "", { engine });
    expect(id).not.toBeNull();
    const [record] = engine.pending();
    // Re-encrypted by dispatch, but the plaintext round-trips.
    expect(isEncryptedJobInput(record?.input)).toBe(true);
    expect(decryptJobInput(record?.input)).toBe("secret-input");
  });
});

describe("queueMetrics", () => {
  test("snapshots pending, failed, and live workers", async () => {
    const engine = createMemoryQueue();
    setDefaultEngine(engine);
    const job = defineJob({ handler: async () => "ok" });
    await dispatch(job, 1, { engine, queue: "mail" });
    await dispatch(job, 2, { engine, queue: "mail" });
    await dispatch(job, 3, { engine });
    let metrics = queueMetrics(engine);
    expect(metrics.pending).toBe(3);
    expect(metrics.pendingByQueue).toEqual({ mail: 2, default: 1 });
    expect(metrics.failed).toBe(0);
    expect(metrics.workers).toBe(0);
    const worker = startWorker({ engine, pollMs: 1 });
    metrics = queueMetrics(engine);
    expect(metrics.workers).toBe(1);
    await worker.stop();
    metrics = queueMetrics(engine);
    expect(metrics.pending).toBe(0);
    expect(metrics.processed).toBe(0); // stopped worker unregistered
    expect(metrics.workers).toBe(0);
  });

  test("failed registry feeds the failed count", async () => {
    const engine = createMemoryQueue();
    setDefaultEngine(engine);
    const bad = defineJob({
      handler: async () => {
        throw new Error("nope");
      },
    });
    await dispatch(bad, 1, { engine });
    const worker = startWorker({
      engine,
      pollMs: 1,
      sleeper: async () => undefined,
    });
    await worker.stop();
    expect(queueMetrics(engine).failed).toBe(1);
  });
});
