// Dispatch tests — enqueue, inline, chains, batches.

import { describe, expect, test } from "bun:test";

import { defineJob } from "./job";
import type { StandardSchema } from "./job";
import {
  dispatch,
  dispatchBatch,
  dispatchChain,
  dispatchMany,
  dispatchSync,
} from "./job";
import { createMemoryQueue } from "./queue";
import { getDefaultEngine, resetDefaultEngine } from "./queue";
import type { Sleeper } from "./worker";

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

function recorder(): { delays: number[]; sleeper: Sleeper } {
  const delays: number[] = [];
  return {
    delays,
    sleeper: async (ms: number) => {
      delays.push(ms);
    },
  };
}

describe("dispatch", () => {
  test("dispatchMany enqueues every input in order", async () => {
    const engine = createMemoryQueue();
    const Job = defineJob({
      input: stringSchema(),
      handler: async (value: string) => value,
    });
    const ids = await dispatchMany(Job, ["a", "b", "c"], { engine });
    expect(ids).toHaveLength(3);
    expect(engine.pending().map((record) => record.input)).toEqual([
      "a",
      "b",
      "c",
    ]);
  });

  test("enqueues validated input and returns a record id", async () => {
    const engine = createMemoryQueue();
    const MailJob = defineJob({
      input: stringSchema(),
      queue: "mail",
      handler: async (to) => `sent:${to}`,
    });
    const id = await dispatch(MailJob, "ada@example.com", { engine });
    expect(typeof id).toBe("string");
    expect(await engine.size("mail")).toBe(1);
    expect(engine.pending()[0]?.input).toBe("ada@example.com");
  });

  test("rejects invalid input without enqueueing", async () => {
    const engine = createMemoryQueue();
    const MailJob = defineJob({
      input: stringSchema(),
      handler: async (to: string) => to,
    });
    await expect(
      dispatch(MailJob, 42 as unknown as string, { engine })
    ).rejects.toThrow("expected string");
    expect(await engine.size()).toBe(0);
  });

  test("delayMs defers due; past runAt is due immediately", async () => {
    const engine = createMemoryQueue();
    const LaterJob = defineJob({ handler: async () => "ok" });
    await dispatch(LaterJob, undefined, {
      engine,
      delayMs: 60_000,
      now: () => 1000,
    });
    expect(await engine.due(1000)).toEqual([]);
    expect((await engine.due(61_000)).length).toBe(1);

    const NowJob = defineJob({ handler: async () => "ok" });
    await dispatch(NowJob, undefined, {
      engine,
      runAt: 500,
      now: () => 1000,
    });
    expect((await engine.due(1000)).map((record) => record.job)).toContain(
      NowJob
    );
  });

  test("uses the default engine when none is passed", async () => {
    resetDefaultEngine();
    const DefaultJob = defineJob({ handler: async () => "ok" });
    await dispatch(DefaultJob, undefined);
    expect(await getDefaultEngine().size()).toBe(1);
    resetDefaultEngine();
  });
});

describe("dispatchSync", () => {
  test("runs inline and returns the handler result", async () => {
    const DoubleJob = defineJob({
      handler: async (input: number) => input * 2,
    });
    expect(await dispatchSync(DoubleJob, 21)).toBe(42);
  });

  test("fires onSuccess; on failure fires onFailure and rethrows", async () => {
    const events: string[] = [];
    const OkJob = defineJob({
      handler: async () => "fine",
      onSuccess: async () => {
        events.push("success");
      },
      onFailure: async () => {
        events.push("failure");
      },
    });
    await dispatchSync(OkJob, undefined);
    expect(events).toEqual(["success"]);

    const BadJob = defineJob({
      handler: async () => {
        throw new Error("nope");
      },
      onSuccess: async () => {
        events.push("success");
      },
      onFailure: async () => {
        events.push("failure");
      },
    });
    await expect(dispatchSync(BadJob, undefined)).rejects.toThrow("nope");
    expect(events).toEqual(["success", "failure"]);
  });
});

describe("dispatchChain", () => {
  test("runs entries sequentially and collects results", async () => {
    const order: string[] = [];
    const chain = [1, 2, 3].map((n) =>
      defineJob({
        handler: async () => {
          order.push(`job-${String(n)}`);
          return n;
        },
      })
    );
    const result = await dispatchChain(
      chain.map((job) => ({ job, input: undefined }))
    );
    expect(result).toEqual({ ok: true, results: [1, 2, 3] });
    expect(order).toEqual(["job-1", "job-2", "job-3"]);
  });

  test("short-circuits on failure and calls catch with index", async () => {
    const ran: string[] = [];
    const caught: Array<{ index: number; message: string }> = [];
    const FirstJob = defineJob({
      handler: async () => {
        ran.push("first");
        return 1;
      },
    });
    const FailJob = defineJob({
      handler: async () => {
        ran.push("fail");
        throw new Error("chain broke");
      },
    });
    const NeverJob = defineJob({
      handler: async () => {
        ran.push("never");
        return 3;
      },
    });
    const result = await dispatchChain(
      [
        { job: FirstJob, input: undefined },
        { job: FailJob, input: undefined },
        { job: NeverJob, input: undefined },
      ],
      {
        catch: async (error, _entry, index) => {
          caught.push({ index, message: (error as Error).message });
        },
      }
    );
    expect(result.ok).toBe(false);
    expect(result.failedIndex).toBe(1);
    expect(result.results).toEqual([1]);
    expect(ran).toEqual(["first", "fail"]);
    expect(caught).toEqual([{ index: 1, message: "chain broke" }]);
  });

  test("retries a flaky step with the job policy", async () => {
    const { delays, sleeper } = recorder();
    let calls = 0;
    const FlakyJob = defineJob({
      tries: 2,
      backoffMs: 1000,
      jitter: false,
      handler: async () => {
        calls += 1;
        if (calls === 1) throw new Error("flaky");
        return "recovered";
      },
    });
    const result = await dispatchChain([{ job: FlakyJob, input: undefined }], {
      sleeper,
    });
    expect(result).toEqual({ ok: true, results: ["recovered"] });
    expect(calls).toBe(2);
    expect(delays).toEqual([1000]);
  });
});

describe("dispatchBatch", () => {
  test("then + finally fire when everything succeeds", async () => {
    const events: string[] = [];
    const jobs = [1, 2].map((n) => defineJob({ handler: async () => n * 10 }));
    const result = await dispatchBatch({
      jobs: jobs.map((job) => ({ job, input: undefined })),
      then: async (results) => {
        events.push(`then:${results.join(",")}`);
      },
      catch: async () => {
        events.push("catch");
      },
      finally: async () => {
        events.push("finally");
      },
    });
    expect(result.ok).toBe(true);
    expect(result.results).toEqual([10, 20]);
    expect(result.errors).toEqual([]);
    expect(result.skipped).toBe(0);
    expect(typeof result.handle.id).toBe("string");
    expect(result.handle.progress()).toEqual({
      id: result.handle.id,
      total: 2,
      pending: 0,
      completed: 2,
      failed: 0,
      skipped: 0,
      cancelled: false,
    });
    expect(events).toEqual(["then:10,20", "finally"]);
  });

  test("catch fires and ok is false when a member fails", async () => {
    const events: string[] = [];
    const OkJob = defineJob({ handler: async () => "ok" });
    const BadJob = defineJob({
      handler: async () => {
        throw new Error("bad member");
      },
    });
    const result = await dispatchBatch({
      jobs: [
        { job: OkJob, input: undefined },
        { job: BadJob, input: undefined },
      ],
      then: async () => {
        events.push("then");
      },
      catch: async (errors) => {
        events.push(`catch:${String(errors.length)}`);
      },
      finally: async () => {
        events.push("finally");
      },
    });
    expect(result.ok).toBe(false);
    expect(result.results).toEqual(["ok", undefined]);
    expect(result.errors.length).toBe(1);
    expect(events).toEqual(["catch:1", "finally"]);
  });

  test("allowFailures still fires then and reports ok", async () => {
    const events: string[] = [];
    const OkJob = defineJob({ handler: async () => "ok" });
    const BadJob = defineJob({
      handler: async () => {
        throw new Error("tolerated");
      },
    });
    const result = await dispatchBatch({
      jobs: [
        { job: OkJob, input: undefined },
        { job: BadJob, input: undefined },
      ],
      allowFailures: true,
      then: async () => {
        events.push("then");
      },
      catch: async () => {
        events.push("catch");
      },
    });
    expect(result.ok).toBe(true);
    expect(result.errors.length).toBe(1);
    expect(events).toEqual(["catch", "then"]);
  });
});
