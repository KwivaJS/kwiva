// defineJob unit tests — factory, validation, backoff, single execution.

import { describe, expect, test } from "bun:test";

import { ValidationError } from "@kwiva/core";
import {
  computeBackoffDelay,
  defineJob,
  executeJobOnce,
  validateJobInput,
} from "./define-job";
import type { StandardSchema } from "./define-job";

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

describe("defineJob", () => {
  test("applies defaults (default queue, one try, exponential, jitter)", () => {
    const SendEmailJob = defineJob({ handler: async () => "sent" });
    expect(SendEmailJob.kind).toBe("job");
    expect(SendEmailJob.queue).toBe("default");
    expect(SendEmailJob.tries).toBe(1);
    expect(SendEmailJob.backoff).toBe("exponential");
    expect(SendEmailJob.baseDelayMs).toBe(1000);
    expect(SendEmailJob.maxBackoffMs).toBe(30_000);
    expect(SendEmailJob.jitter).toBe(true);
    expect(SendEmailJob.timeoutMs).toBeUndefined();
    expect(SendEmailJob.middleware).toEqual([]);
    expect(Object.isFrozen(SendEmailJob)).toBe(true);
  });

  test("honors explicit options (backoffMs wins over baseMs)", () => {
    const RetryJob = defineJob({
      queue: "mail",
      tries: 3,
      backoff: "fixed",
      baseMs: 50,
      backoffMs: 75,
      maxBackoffMs: 500,
      jitter: false,
      timeoutMs: 1000,
      handler: async () => undefined,
    });
    expect(RetryJob.queue).toBe("mail");
    expect(RetryJob.tries).toBe(3);
    expect(RetryJob.backoff).toBe("fixed");
    expect(RetryJob.baseDelayMs).toBe(75);
    expect(RetryJob.maxBackoffMs).toBe(500);
    expect(RetryJob.jitter).toBe(false);
    expect(RetryJob.timeoutMs).toBe(1000);
  });

  test("rejects malformed options", () => {
    expect(() =>
      defineJob({ handler: undefined as unknown as () => unknown })
    ).toThrow(TypeError);
    expect(() => defineJob({ tries: 0, handler: async () => 0 })).toThrow(
      TypeError
    );
    expect(() => defineJob({ queue: "", handler: async () => 0 })).toThrow(
      TypeError
    );
    expect(() => defineJob({ timeoutMs: 0, handler: async () => 0 })).toThrow(
      TypeError
    );
    expect(() => defineJob({ backoffMs: -1, handler: async () => 0 })).toThrow(
      TypeError
    );
  });
});

describe("validateJobInput", () => {
  test("passes input through when no schema is set", async () => {
    const AnyJob = defineJob<unknown>({ handler: async (input) => input });
    expect(await validateJobInput(AnyJob, { a: 1 })).toEqual({ a: 1 });
  });

  test("returns the coerced value on success", async () => {
    const NameJob = defineJob({
      input: stringSchema(),
      handler: async (s) => s,
    });
    expect(await validateJobInput(NameJob, "ada")).toBe("ada");
  });

  test("throws ValidationError with issue messages", async () => {
    const NameJob = defineJob({
      input: stringSchema(),
      handler: async (s) => s,
    });
    const err = await validateJobInput(NameJob, 42).then(
      () => undefined,
      (caught: unknown) => caught
    );
    expect(err).toBeInstanceOf(ValidationError);
    expect((err as Error).message).toContain("expected string");
  });
});

describe("computeBackoffDelay", () => {
  test("fixed backoff ignores the attempt number", () => {
    const FixedJob = defineJob({
      backoff: "fixed",
      backoffMs: 200,
      jitter: false,
      handler: async () => 0,
    });
    expect(computeBackoffDelay(FixedJob, 1)).toBe(200);
    expect(computeBackoffDelay(FixedJob, 5)).toBe(200);
  });

  test("exponential backoff doubles per attempt and caps", () => {
    const ExpJob = defineJob({
      backoff: "exponential",
      backoffMs: 100,
      maxBackoffMs: 250,
      jitter: false,
      handler: async () => 0,
    });
    expect(computeBackoffDelay(ExpJob, 1)).toBe(100);
    expect(computeBackoffDelay(ExpJob, 2)).toBe(200);
    expect(computeBackoffDelay(ExpJob, 3)).toBe(250);
  });

  test("jitter scales within [0.5x, 1x] of the capped delay", () => {
    const JitterJob = defineJob({
      backoffMs: 1000,
      jitter: true,
      handler: async () => 0,
    });
    expect(computeBackoffDelay(JitterJob, 1, () => 0)).toBe(500);
    expect(
      computeBackoffDelay(JitterJob, 1, () => 0.999999)
    ).toBeLessThanOrEqual(1000);
  });
});

describe("executeJobOnce", () => {
  test("runs the handler with validated input and attempt context", async () => {
    const EchoJob = defineJob({
      input: stringSchema(),
      handler: async (input, ctx) => `${input}:${String(ctx.attempt)}`,
    });
    const result = await executeJobOnce(EchoJob, "hi", {
      id: "id-1",
      queue: "default",
      attempt: 2,
    });
    expect(result).toBe("hi:2");
  });

  test("runs middleware outermost-first around the handler", async () => {
    const order: string[] = [];
    const EchoJob = defineJob({
      middleware: [
        async (_ctx, next) => {
          order.push("m1-in");
          const out = await next();
          order.push("m1-out");
          return out;
        },
        async (_ctx, next) => {
          order.push("m2-in");
          const out = await next();
          order.push("m2-out");
          return out;
        },
      ],
      handler: async () => {
        order.push("handler");
        return "done";
      },
    });
    const result = await executeJobOnce(EchoJob, undefined, {
      id: "id-1",
      queue: "default",
      attempt: 1,
    });
    expect(result).toBe("done");
    expect(order).toEqual(["m1-in", "m2-in", "handler", "m2-out", "m1-out"]);
  });

  test("rejects when the handler exceeds timeoutMs", async () => {
    const SlowJob = defineJob({
      timeoutMs: 10,
      handler: async () => new Promise(() => undefined),
    });
    const err = await executeJobOnce(SlowJob, undefined, {
      id: "id-1",
      queue: "default",
      attempt: 1,
    }).then(
      () => undefined,
      (caught: unknown) => caught
    );
    expect(err).toBeInstanceOf(Error);
    expect((err as Error).message).toContain("timed out");
  });

  test("rejects invalid input before the handler runs", async () => {
    let ran = false;
    const NameJob = defineJob({
      input: stringSchema(),
      handler: async () => {
        ran = true;
        return "no";
      },
    });
    await expect(
      executeJobOnce(NameJob, 42, { id: "id-1", queue: "default", attempt: 1 })
    ).rejects.toBeInstanceOf(ValidationError);
    expect(ran).toBe(false);
  });
});
