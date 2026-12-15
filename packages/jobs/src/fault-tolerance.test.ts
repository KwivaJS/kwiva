// Fault tolerance: what survives a lost lease, a worker restart, or a failing
// backend. A real process kill cannot be simulated in-process; the engine-level
// lease expiry below is the deterministic equivalent of a crashed worker.

import { describe, expect, test } from "bun:test";

import {
  clearUnique,
  createMemoryQueue,
  defineJob,
  dispatch,
  startWorker,
  type QueueEngine,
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

describe("fault tolerance", () => {
  test("an expired lease is redelivered with the lost attempt recorded", async () => {
    let now = 0;
    const engine = createMemoryQueue({ now: () => now });
    const Job = defineJob({ handler: () => undefined });
    await dispatch(Job, undefined, { engine, now: () => now });

    const [first] = await engine.lease(["default"], 1, 100);
    expect(first?.attempts).toBe(0);

    // The worker "crashed": no ack, no heartbeat. The lease lapses.
    now = 150;
    const [second] = await engine.lease(["default"], 1, 100);
    expect(second?.id).toBe(first?.id as string);
    expect(second?.attempts).toBe(1);
  });

  test("a persisted retry resumes in a new worker", async () => {
    const engine = createMemoryQueue();
    let calls = 0;
    const Job = defineJob({
      tries: 2,
      backoffMs: 10,
      jitter: false,
      handler: async () => {
        calls += 1;
        if (calls === 1) throw new Error("first");
        return "ok";
      },
    });
    await dispatch(Job, undefined, { engine });

    const first = startWorker({ engine, pollMs: 1 });
    await waitFor(() => engine.pending()[0]?.attempts === 1);
    await first.stop();

    // A new process would see the same persisted attempt count.
    const second = startWorker({ engine, pollMs: 1 });
    await waitFor(() => calls === 2);
    await second.stop();
    expect(await engine.size()).toBe(0);
  });

  test("a backend enqueue failure surfaces to the dispatcher", async () => {
    const engine = createMemoryQueue();
    const failing: QueueEngine = {
      ...engine,
      async enqueue() {
        throw new Error("db down");
      },
    };
    const Job = defineJob({ handler: () => undefined });
    await expect(
      dispatch(Job, undefined, { engine: failing })
    ).rejects.toThrow("db down");
  });

  test("a unique job dispatches once while the first is pending", async () => {
    clearUnique();
    const engine = createMemoryQueue();
    const Job = defineJob({
      unique: { key: () => "fault-tolerance-key" },
      handler: () => undefined,
    });
    const first = await dispatch(Job, undefined, { engine });
    const second = await dispatch(Job, undefined, { engine });
    expect(second).toBe(first);
    clearUnique();
  });
});
