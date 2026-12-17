// Worker tests — polling, retries, exhaustion, timeouts, draining.

import { beforeEach, describe, expect, test } from "bun:test";

import { defineJob } from "./job";
import type { StandardSchema } from "./job";
import { dispatch } from "./job";
import { clearFailed, failedJobs } from "./failed";
import { BatchCancelledError } from "./middleware";
import { createMemoryQueue } from "./queue";
import type { DurableQueueEngine, QueueEngine } from "./queue";
import { executeWithRetry, startWorker } from "./worker";
import type { Sleeper } from "./worker";

function settle(ms = 50): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

async function waitFor(check: () => boolean): Promise<void> {
  const deadline = Date.now() + 2_000;
  while (!check() && Date.now() < deadline) await settle(5);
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
    expect(await engine.size()).toBe(0);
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
      backoffMs: 1,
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
    // Normal retries are owned by the engine: the worker never sleeps.
    expect(delays).toEqual([]);
    expect(events).toEqual(["success"]);
    expect(await engine.size()).toBe(0);
  });

  test("exhaustion records the failed job and fires onFailure", async () => {
    const engine = createMemoryQueue();
    const { delays, sleeper } = recorder();
    const failures: string[] = [];
    const DoomedJob = defineJob({
      tries: 2,
      backoffMs: 1,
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
    expect(delays).toEqual([]);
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
    await engine.enqueue({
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
    expect(await engine.size("mail")).toBe(1);
  });

  test("delayed jobs wait until due", async () => {
    let now = 1000;
    const engine = createMemoryQueue({ now: () => now });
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

describe("worker settlement", () => {
  test("settles a record whose job throws a control-flow error", async () => {
    const engine = createMemoryQueue();
    const CancelledJob = defineJob({
      unique: { key: () => "only" },
      handler: async () => {
        throw new BatchCancelledError("batch-1");
      },
    });
    const first = await dispatch(CancelledJob, undefined, { engine });
    const worker = startWorker({ engine, pollMs: 5 });
    await settle();
    await worker.stop();
    // Acked (not failed), claim released, and no poison record remains.
    expect(await engine.size()).toBe(0);
    expect(failedJobs()).toEqual([]);
    expect(worker.stats()).toMatchObject({ processed: 1, inFlight: 0 });
    // The unique key settled too: a fresh dispatch gets a new record.
    const second = await dispatch(CancelledJob, undefined, { engine });
    expect(second).not.toBe(first);
  });

  test("settles a crashing task as a terminal failure", async () => {
    const engine = createMemoryQueue();
    const CrashingJob = defineJob({
      tries: 1,
      handler: async () => {
        throw new Error("crashed");
      },
    });
    await dispatch(CrashingJob, "payload", { engine });
    const worker = startWorker({ engine, pollMs: 5 });
    await settle();
    await worker.stop();
    expect(await engine.size()).toBe(0);
    expect(failedJobs().length).toBe(1);
    expect(failedJobs()[0]?.error).toBe("crashed");
    expect(worker.stats()).toMatchObject({ processed: 1, failed: 1 });
  });

  test("persists a retry through the engine with the consumed attempt", async () => {
    const engine = createMemoryQueue();
    let calls = 0;
    const FlakyJob = defineJob({
      tries: 2,
      backoffMs: 50,
      jitter: false,
      handler: async () => {
        calls += 1;
        if (calls === 1) throw new Error("flaky");
        return "ok";
      },
    });
    await dispatch(FlakyJob, undefined, { engine });
    const worker = startWorker({ engine, pollMs: 5 });
    await waitFor(() => engine.pending()[0]?.attempts === 1);
    const requeued = engine.pending()[0];
    expect(requeued?.attempts).toBe(1);
    expect(requeued?.runAt).toBeGreaterThan(requeued?.enqueuedAt ?? 0);
    await waitFor(() => calls === 2);
    await worker.stop();
    expect(await engine.size()).toBe(0);
  });

  test("reports absolute attempts for records that already ran", async () => {
    const engine = createMemoryQueue();
    const DoomedJob = defineJob({
      tries: 1,
      handler: async () => {
        throw new Error("doomed");
      },
    });
    await engine.enqueue({
      job: DoomedJob,
      input: undefined,
      queue: "default",
      runAt: 0,
      attempts: 6,
      enqueuedAt: 0,
    });
    const worker = startWorker({ engine, pollMs: 5 });
    await settle();
    await worker.stop();
    // Start attempt is 7 (absolute); the old code reported 6 + 7 = 13.
    expect(failedJobs()[0]?.attempts).toBe(7);
  });

  test("two workers never run the same record", async () => {
    const engine = createMemoryQueue();
    let release: (() => void) | undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    let runs = 0;
    const SlowJob = defineJob({
      handler: async () => {
        runs += 1;
        await gate;
      },
    });
    await dispatch(SlowJob, undefined, { engine });
    const first = startWorker({ engine, pollMs: 1, concurrency: 1 });
    const second = startWorker({ engine, pollMs: 1, concurrency: 1 });
    await settle();
    release?.();
    await settle();
    await first.stop();
    await second.stop();
    expect(runs).toBe(1);
    expect(await engine.size()).toBe(0);
  });

  test("awaits durable settlement instead of the sync ack", async () => {
    const base = createMemoryQueue();
    const settled: string[] = [];
    const durable: DurableQueueEngine = {
      ...base,
      async start(): Promise<void> {},
      async stop(): Promise<void> {},
      async health(): Promise<boolean> {
        return true;
      },
      async ack(id: string): Promise<void> {
        settled.push(`complete:${id}`);
        await base.ack(id);
      },
      async fail(id: string, error: unknown): Promise<void> {
        settled.push(`fail:${id}`);
        await base.fail(id, error);
      },
    };
    const OkJob = defineJob({ handler: async () => "ok" });
    const id = await dispatch(OkJob, undefined, { engine: durable });
    const worker = startWorker({ engine: durable, pollMs: 5 });
    await settle();
    await worker.stop();
    expect(settled).toEqual([`complete:${id}`]);
    expect(await base.size()).toBe(0);
  });
});

describe("worker leases", () => {
  test("heartbeats keep a running job leased", async () => {
    const base = createMemoryQueue();
    let heartbeats = 0;
    const engine: QueueEngine = {
      ...base,
      async heartbeat(id, leaseMs) {
        heartbeats += 1;
        return base.heartbeat(id, leaseMs);
      },
    };
    let release: (() => void) | undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const BlockingJob = defineJob({
      handler: async () => {
        await gate;
        return "done";
      },
    });
    await dispatch(BlockingJob, undefined, { engine });
    // A long lease keeps the assertion deterministic under suite load: the
    // blocked handler must not be redelivered just because heartbeats slipped.
    const worker = startWorker({
      engine,
      pollMs: 1,
      leaseMs: 5000,
      heartbeatMs: 20,
    });
    await settle(80);
    expect(heartbeats).toBeGreaterThan(0);
    // Still leased: a competing claim finds nothing.
    expect(await engine.lease(undefined, 1, 5000)).toEqual([]);
    release?.();
    await worker.stop();
    expect(worker.stats()).toMatchObject({ processed: 1, succeeded: 1 });
  });

  test("an expired lease is redelivered to another worker", async () => {
    const base = createMemoryQueue();
    const attempts: number[] = [];
    const engine: QueueEngine = {
      ...base,
      async lease(queues, limit, leaseMs) {
        const records = await base.lease(queues, limit, leaseMs);
        attempts.push(...records.map((record) => record.attempts));
        return records;
      },
    };
    let runs = 0;
    let release: (() => void) | undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const SlowJob = defineJob({
      handler: async () => {
        runs += 1;
        await gate;
      },
    });
    await dispatch(SlowJob, undefined, { engine });
    const crashed = startWorker({
      engine,
      pollMs: 1,
      leaseMs: 20,
      heartbeatMs: 0,
      concurrency: 1,
    });
    await waitFor(() => runs === 1);
    const rescuer = startWorker({
      engine,
      pollMs: 1,
      leaseMs: 20,
      heartbeatMs: 0,
      concurrency: 1,
    });
    await waitFor(() => runs === 2);
    // The redelivered attempt was recorded on the record.
    expect(attempts).toContain(1);
    release?.();
    await crashed.stop();
    await rescuer.stop();
  });
});
