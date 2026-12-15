// Cancellation tests for the worker: abort on timeout, abort on shutdown
// (requeue, not fail), and abort during a backoff sleep.

import { describe, expect, test } from "bun:test";

import {
  createMemoryQueue,
  defineJob,
  dispatch,
  dispatchSync,
  onJobEvent,
  startWorker,
} from "./index";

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

describe("job cancellation", () => {
  test("timeout aborts the handler signal", async () => {
    let reason: unknown;
    const Timed = defineJob({
      timeoutMs: 5,
      handler: (_input, ctx) =>
        new Promise((_resolve, reject) => {
          ctx.signal.addEventListener("abort", () => {
            reason = ctx.signal.reason;
            reject(ctx.signal.reason);
          });
        }),
    });
    await expect(dispatchSync(Timed, undefined)).rejects.toBeDefined();
    expect(reason).toBeDefined();
  });

  test("shutdown aborts in-flight work and requeues it", async () => {
    const engine = createMemoryQueue();
    let started!: () => void;
    const running = new Promise<void>((resolve) => {
      started = resolve;
    });
    let aborted = false;
    const Slow = defineJob({
      handler: (_input, ctx) =>
        new Promise((_resolve, reject) => {
          started();
          ctx.signal.addEventListener("abort", () => {
            aborted = true;
            reject(ctx.signal.reason);
          });
        }),
    });

    await dispatch(Slow, undefined, { engine });
    const worker = startWorker({
      engine,
      pollMs: 1,
      shutdownGraceMs: 0,
    });
    await running;
    await worker.stop();

    expect(aborted).toBe(true);
    const pending = engine.pending();
    expect(pending).toHaveLength(1);
    expect(pending[0]?.attempts).toBe(0);
  });

  test("abort interrupts a backoff sleep", async () => {
    const engine = createMemoryQueue();
    const Failing = defineJob({
      tries: 3,
      backoffMs: 60_000,
      jitter: false,
      handler: () => {
        throw new Error("boom");
      },
    });
    let retries = 0;
    const off = onJobEvent("retrying", () => {
      retries += 1;
    });
    const sleeper = (): Promise<void> => new Promise<void>(() => undefined);

    await dispatch(Failing, undefined, { engine });
    const worker = startWorker({
      engine,
      pollMs: 1,
      sleeper,
      shutdownGraceMs: 0,
    });
    try {
      await waitFor(() => retries > 0);
      const started = Date.now();
      await worker.stop();
      expect(Date.now() - started).toBeLessThan(1_000);
    } finally {
      off();
    }
  });
});
