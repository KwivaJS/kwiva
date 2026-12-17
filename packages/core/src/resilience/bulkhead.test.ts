// Bulkhead: bounded concurrency, bounded FIFO queue, typed rejection (ADR-0146).

import { describe, expect, test } from "bun:test";

import { bulkhead } from "./bulkhead";
import { BulkheadFullError } from "./errors";

function deferred<T = void>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe("bulkhead", () => {
  test("limits concurrency and queues the overflow", async () => {
    const gate = deferred();
    const started = deferred();
    const bh = bulkhead("db", { limit: 2, queue: 1 });
    let active = 0;
    let peak = 0;
    let startedCount = 0;
    const task = async (): Promise<void> => {
      active += 1;
      startedCount += 1;
      peak = Math.max(peak, active);
      if (startedCount === 2) started.resolve();
      await gate.promise;
      active -= 1;
    };

    const first = bh.execute(task);
    const second = bh.execute(task);
    const third = bh.execute(task);
    await started.promise;
    expect(bh.stats()).toMatchObject({ active: 2, queued: 1 });

    gate.resolve();
    await Promise.all([first, second, third]);
    expect(peak).toBe(2);
    expect(bh.stats()).toMatchObject({
      active: 0,
      queued: 0,
      completed: 3,
      rejected: 0,
    });
  });

  test("rejects with a typed error when the queue is full", async () => {
    const gate = deferred();
    const started = deferred();
    const bh = bulkhead("db", { limit: 1, queue: 1 });
    const first = bh.execute(async () => {
      started.resolve();
      await gate.promise;
    });
    await started.promise;
    const second = bh.execute(async () => "queued");

    await expect(bh.execute(async () => "overflow")).rejects.toBeInstanceOf(
      BulkheadFullError
    );
    expect(bh.stats().rejected).toBe(1);

    gate.resolve();
    await Promise.all([first, second]);
  });

  test("drains the queue in FIFO order", async () => {
    const gate = deferred();
    const started = deferred();
    const bh = bulkhead("queue", { limit: 1, queue: 3 });
    const order: number[] = [];
    const first = bh.execute(async () => {
      started.resolve();
      await gate.promise;
      order.push(0);
    });
    await started.promise;
    const rest = [1, 2, 3].map((n) =>
      bh.execute(async () => {
        order.push(n);
      })
    );
    gate.resolve();
    await Promise.all([first, ...rest]);
    expect(order).toEqual([0, 1, 2, 3]);
  });

  test("a synchronous throw still releases the slot", async () => {
    const bh = bulkhead("db", { limit: 1 });
    await expect(
      bh.execute(() => {
        throw new Error("boom");
      })
    ).rejects.toThrow("boom");
    expect(await bh.execute(async () => "next")).toBe("next");
    expect(bh.stats()).toMatchObject({ active: 0, completed: 1 });
  });

  test("invalid options are rejected", () => {
    expect(() => bulkhead("x", { limit: 0 })).toThrow(/limit/);
    expect(() => bulkhead("x", { limit: 1, queue: -1 })).toThrow(/queue/);
  });
});
