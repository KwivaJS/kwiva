// Worker tests — polling, retries, exhaustion, timeouts, draining.

import { beforeEach, describe, expect, test } from "bun:test";

import { defineJob } from "./define-job";
import type { StandardSchema } from "./define-job";
import { dispatch } from "./dispatch";
import { clearFailed, failedJobs } from "./failed";
import { createMemoryQueue } from "./queue";
import { executeWithRetry, startWorker } from "./worker";
import type { Sleeper } from "./worker";

function settle(ms = 50): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

function recorder(): { delays: number[]; sleeper: Sleeper } {
  const delays: number[] = [];
  return {
    delays,
    sleeper: async (ms: number) => {
      delays.push(ms);
    },
  };
}

function stringSchema(): StandardSchema<unknown, string> {
  return {
    "~standard": {
      version: 1,
      vendor: "test",
      validate: (value: unknown) =>
        typeof value === "string"
          ? { value }
          : { issues: [{ message: "expected string" }] },
    },
  };
}

beforeEach(() => {
  clearFailed();
});

describe("executeWithRetry", () => {
  test("succeeds first try with attempt count 1", async () => {
    const OkJob = defineJob({ handler: async () => "value" });
    const outcome = await executeWithRetry(OkJob, undefined);
    expect(outcome).toEqual({ ok: true, value: "value", attempts: 1 });
  });

  test("backs off between attempts with the job policy", async () => {
    const { delays, sleeper } = recorder();
    let calls = 0;
    const FlakyJob = defineJob({
      tries: 3,
      backoffMs: 100,
      jitter: false,
      handler: async () => {
        calls += 1;
        if (calls < 3) throw new Error(`fail-${String(calls)}`);
        return "recovered";
      },
    });
    const outcome = await executeWithRetry(FlakyJob, undefined, { sleeper });
    expect(outcome).toEqual({ ok: true, value: "recovered", attempts: 3 });
    expect(delays).toEqual([100, 200]);
  });

  test("returns the last error after exhaustion", async () => {
    const { delays, sleeper } = recorder();
    const AlwaysJob = defineJob({
      tries: 2,
      backoffMs: 50,
      jitter: false,
      handler: async () => {
        throw new Error("always");
      },
    });
    const outcome = await executeWithRetry(AlwaysJob, undefined, { sleeper });
    expect(outcome.ok).toBe(false);
    if (!outcome.ok) {
      expect((outcome.error as Error).message).toBe("always");
      expect(outcome.attempts).toBe(2);
    }
    expect(delays).toEqual([50]);
  });

  test("validation failures are fail-fast (no retries, no sleeps)", async () => {
    const { delays, sleeper } = recorder();
    const StrictJob = defineJob({
      input: stringSchema(),
      tries: 5,
      handler: async (value: string) => value,
    });
    const outcome = await executeWithRetry(StrictJob, 42, { sleeper });
    expect(outcome.ok).toBe(false);
    if (!outcome.ok) {
      expect(outcome.attempts).toBe(1);
    }
    expect(delays).toEqual([]);
  });
});

describe("startWorker", () => {
  test("executes due jobs, acks them, and reports stats", async () => {
    const engine = createMemoryQueue();
    const seen: string[] = [];
    const HelloJob = defineJob({
      handler: async (name: string) => {
        seen.push(name);
        return `hi:${name}`;
      },
    });
    await dispatch(HelloJob, "ada", { engine });
    const worker = startWorker({ engine, pollMs: 5 });
    await settle();
    await worker.stop();
    expect(seen).toEqual(["ada"]);
    expect(engine.size()).toBe(0);
    expect(worker.stats()).toMatchObject({
      processed: 1,
      succeeded: 1,
      failed: 0,
      inFlight: 0,
    });
  });

  test("retries with backoff then succeeds (hooks fire once)", async () => {
    const engine = createMemoryQueue();
    const { delays, sleeper } = recorder();
    const events: string[] = [];
    let calls = 0;
    const FlakyJob = defineJob({
      tries: 2,
      backoffMs: 1000,
      jitter: false,
      handler: async () => {
        calls += 1;
        if (calls === 1) throw new Error("flaky");
        return "ok";
      },
      onSuccess: async () => {
        events.push("success");
      },
      onFailure: async () => {
        events.push("failure");
      },
    });
    await dispatch(FlakyJob, undefined, { engine });
    const worker = startWorker({ engine, pollMs: 5, sleeper });
    await settle();
    await worker.stop();
    expect(calls).toBe(2);
    expect(delays).toEqual([1000]);
    expect(events).toEqual(["success"]);
    expect(engine.size()).toBe(0);
  });

  test("exhaustion records the failed job and fires onFailure", async () => {
    const engine = createMemoryQueue();
    const { delays, sleeper } = recorder();
    const failures: string[] = [];
    const DoomedJob = defineJob({
      tries: 2,
      backoffMs: 25,
      jitter: false,
      handler: async () => {
        throw new Error("doomed");
      },
      onFailure: async () => {
        failures.push("hook");
      },
    });
    await dispatch(DoomedJob, "payload", { engine, now: () => 1000 });
    const worker = startWorker({ engine, pollMs: 5, sleeper });
    await settle();
    await worker.stop();
    expect(delays).toEqual([25]);
    expect(failures).toEqual(["hook"]);
    const failed = failedJobs();
    expect(failed.length).toBe(1);
    expect(failed[0]).toMatchObject({
      attempts: 2,
      input: "payload",
      error: "doomed",
    });
    expect(worker.stats()).toMatchObject({ processed: 1, failed: 1 });
  });

  test("invalid input fails fast with a VALIDATION code", async () => {
    const engine = createMemoryQueue();
    const StrictJob = defineJob({
      input: stringSchema(),
      tries: 3,
      handler: async (value: string) => value,
    });
    // Bypass dispatch-time validation to simulate a poisoned record.
    engine.enqueue({
      job: StrictJob,
      input: 42,
      queue: "default",
      runAt: 0,
      attempts: 0,
      enqueuedAt: 0,
    });
    const worker = startWorker({ engine, pollMs: 5 });
    await settle();
    await worker.stop();
    const failed = failedJobs();
    expect(failed.length).toBe(1);
    expect(failed[0]?.attempts).toBe(1);
    expect(failed[0]?.errorCode).toBe("VALIDATION");
  });

  test("timeouts exhaust to the failed registry", async () => {
    const engine = createMemoryQueue();
    const SlowJob = defineJob({
      timeoutMs: 10,
      tries: 1,
      handler: async () => new Promise(() => undefined),
    });
    await dispatch(SlowJob, undefined, { engine });
    const worker = startWorker({ engine, pollMs: 5 });
    await settle();
    await worker.stop();
    expect(failedJobs().length).toBe(1);
    expect(failedJobs()[0]?.error).toContain("timed out");
  });

  test("only drains selected queues", async () => {
    const engine = createMemoryQueue();
    const MailJob = defineJob({ queue: "mail", handler: async () => "mail" });
    await dispatch(MailJob, undefined, { engine });
    const worker = startWorker({ engine, pollMs: 5, queues: ["default"] });
    await settle();
    await worker.stop();
    expect(engine.size("mail")).toBe(1);
  });

  test("delayed jobs wait until due", async () => {
    let now = 1000;
    const engine = createMemoryQueue();
    let ran = 0;
    const LaterJob = defineJob({
      handler: async () => {
        ran += 1;
        return ran;
      },
    });
    await dispatch(LaterJob, undefined, {
      engine,
      delayMs: 60_000,
      now: () => now,
    });
    const worker = startWorker({ engine, pollMs: 5, now: () => now });
    await settle();
    expect(ran).toBe(0);
    now = 61_001;
    await settle();
    await worker.stop();
    expect(ran).toBe(1);
  });

  test("stop drains in-flight work", async () => {
    const engine = createMemoryQueue();
    let release: (() => void) | undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const BlockingJob = defineJob({
      handler: async () => {
        await gate;
        return "released";
      },
    });
    await dispatch(BlockingJob, undefined, { engine });
    const worker = startWorker({ engine, pollMs: 5 });
    for (let spin = 0; spin < 100 && worker.stats().inFlight === 0; spin += 1) {
      await settle(5);
    }
    expect(worker.stats().inFlight).toBe(1);
    const stopping = worker.stop();
    release?.();
    await stopping;
    expect(worker.stats()).toMatchObject({ processed: 1, succeeded: 1 });
  });

  test("rejects invalid worker options", () => {
    expect(() => startWorker({ concurrency: 0 })).toThrow(TypeError);
    expect(() => startWorker({ pollMs: 0 })).toThrow(TypeError);
  });
});
