// Built-in job middleware — throttle, withoutOverlap,
// skipIfBatchCancelled.

import { describe, expect, test } from "bun:test";

import { runWithBatch } from "@kwivajs/core";

import { defineJob, executeJobOnce } from "./job";
import {
  BatchCancelledError,
  clearOverlapLocks,
  clearThrottleBuckets,
  createThrottleStore,
  JobReleaseError,
  skipIfBatchCancelled,
  throttle,
  withoutOverlap,
} from "./middleware";
import { clearBatchCancelled, markBatchCancelled } from "./batch";
import { executeWithRetry } from "./worker";

describe("throttle", () => {
  test("allows max per window, then releases", async () => {
    clearThrottleBuckets();
    let now = 1_000;
    const job = defineJob({
      tries: 1,
      middleware: [
        throttle("api", { max: 2, windowMs: 60_000, now: () => now }),
      ],
      handler: async () => "ok",
    });
    expect(
      await executeJobOnce(job, undefined, { id: "a", queue: "q", attempt: 1 })
    ).toBe("ok");
    expect(
      await executeJobOnce(job, undefined, { id: "b", queue: "q", attempt: 1 })
    ).toBe("ok");
    const err = await executeJobOnce(job, undefined, {
      id: "c",
      queue: "q",
      attempt: 1,
    }).catch((error: unknown) => error);
    expect(err).toBeInstanceOf(JobReleaseError);
    expect((err as JobReleaseError).delayMs).toBe(60_000);
    // Window lapses → allowed again.
    now = 61_001;
    expect(
      await executeJobOnce(job, undefined, { id: "d", queue: "q", attempt: 1 })
    ).toBe("ok");
    clearThrottleBuckets();
  });

  test("key functions scope per execution", async () => {
    clearThrottleBuckets();
    const job = defineJob({
      tries: 1,
      middleware: [
        throttle((ctx) => String((ctx.input as { tenant: string }).tenant), {
          max: 1,
          windowMs: 60_000,
        }),
      ],
      handler: async () => "ok",
    });
    const run = (tenant: string): Promise<unknown> =>
      executeJobOnce(job, { tenant }, { id: tenant, queue: "q", attempt: 1 });
    expect(await run("a")).toBe("ok");
    expect(await run("b")).toBe("ok");
    await expect(run("a")).rejects.toBeInstanceOf(JobReleaseError);
    clearThrottleBuckets();
  });

  test("rejects degenerate options", () => {
    expect(() => throttle("k", { max: 0, windowMs: 1_000 })).toThrow(TypeError);
    expect(() => throttle("k", { max: 1, windowMs: 0 })).toThrow(TypeError);
  });

  test("a shared store enforces one limit across middleware instances", async () => {
    const store = createThrottleStore();
    const build = () =>
      defineJob({
        tries: 1,
        middleware: [throttle("shared", { max: 1, windowMs: 60_000, store })],
        handler: async () => "ok",
      });
    await executeJobOnce(build(), undefined, {
      id: "a",
      queue: "q",
      attempt: 1,
    });
    await expect(
      executeJobOnce(build(), undefined, { id: "b", queue: "q", attempt: 1 })
    ).rejects.toBeInstanceOf(JobReleaseError);
  });
});

describe("withoutOverlap", () => {
  test("contending attempts release; the lock frees on settle", async () => {
    clearOverlapLocks();
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const job = defineJob({
      tries: 2,
      middleware: [withoutOverlap("report")],
      handler: async () => {
        await gate;
        return "done";
      },
    });
    const first = executeJobOnce(job, undefined, {
      id: "first",
      queue: "q",
      attempt: 1,
    });
    const second = executeJobOnce(job, undefined, {
      id: "second",
      queue: "q",
      attempt: 1,
    });
    await expect(second).rejects.toBeInstanceOf(JobReleaseError);
    release();
    expect(await first).toBe("done");
    // Lock freed → runs again.
    expect(
      await executeJobOnce(job, undefined, {
        id: "third",
        queue: "q",
        attempt: 1,
      })
    ).toBe("done");
    clearOverlapLocks();
  });

  test("expired locks do not block", async () => {
    clearOverlapLocks();
    let now = 1_000;
    const job = defineJob({
      tries: 1,
      middleware: [withoutOverlap("report", { ttlMs: 500, now: () => now })],
      handler: async () => "ok",
    });
    // Simulate a crashed holder: acquire by running, then jump past ttl
    // with the lock still held (never settled) via a hanging handler.
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const hanging = defineJob({
      tries: 1,
      middleware: [withoutOverlap("report", { ttlMs: 500, now: () => now })],
      handler: async () => {
        await gate;
        return "hung";
      },
    });
    const pending = executeJobOnce(hanging, undefined, {
      id: "h",
      queue: "q",
      attempt: 1,
    });
    // Let the hanging attempt acquire the lock (validation yields first).
    await new Promise((resolve) => setTimeout(resolve, 0));
    now = 1_600;
    expect(
      await executeJobOnce(job, undefined, { id: "n", queue: "q", attempt: 1 })
    ).toBe("ok");
    release();
    expect(await pending).toBe("hung");
    clearOverlapLocks();
  });
});

describe("skipIfBatchCancelled", () => {
  test("passes through outside a batch and inside a live one", async () => {
    const job = defineJob({
      tries: 1,
      middleware: [skipIfBatchCancelled()],
      handler: async () => "ok",
    });
    const run = (): Promise<unknown> =>
      executeJobOnce(job, undefined, { id: "x", queue: "q", attempt: 1 });
    expect(await run()).toBe("ok");
    expect(await runWithBatch({ batchId: "b1" }, run)).toBe("ok");
  });

  test("throws BatchCancelledError for cancelled batches", async () => {
    const job = defineJob({
      tries: 1,
      middleware: [skipIfBatchCancelled()],
      handler: async () => "ok",
    });
    markBatchCancelled("b9");
    try {
      await expect(
        runWithBatch({ batchId: "b9" }, () =>
          executeJobOnce(job, undefined, { id: "x", queue: "q", attempt: 1 })
        )
      ).rejects.toBeInstanceOf(BatchCancelledError);
    } finally {
      clearBatchCancelled("b9");
    }
  });
});

describe("release integration", () => {
  test("releases rerun the same attempt without consuming tries", async () => {
    const sleeps: number[] = [];
    let calls = 0;
    const job = defineJob({
      tries: 1,
      middleware: [
        async (_ctx, next) => {
          calls += 1;
          if (calls === 1) throw new JobReleaseError(50);
          return next();
        },
      ],
      handler: async () => "recovered",
    });
    const outcome = await executeWithRetry(job, undefined, {
      sleeper: async (ms: number) => {
        sleeps.push(ms);
      },
    });
    expect(outcome).toEqual({ ok: true, value: "recovered", attempts: 1 });
    expect(sleeps).toEqual([50]);
    expect(calls).toBe(2);
  });

  test("releases are bounded by tries, then the policy applies", async () => {
    const job = defineJob({
      tries: 1,
      middleware: [
        async (_ctx, _next) => {
          throw new JobReleaseError(1);
        },
      ],
      handler: async () => "never",
    });
    const outcome = await executeWithRetry(job, undefined, {
      sleeper: async () => undefined,
    });
    expect(outcome.ok).toBe(false);
    if (!outcome.ok) {
      expect(outcome.error).toBeInstanceOf(JobReleaseError);
    }
  });
});
