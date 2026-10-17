// Job lifecycle events — emission across execution paths.

import { afterEach, describe, expect, test } from "bun:test";

import { defineJob } from "./define-job";
import { dispatchSync } from "./dispatch";
import {
  clearJobEvents,
  emitJobEvent,
  offJobEvent,
  onJobEvent,
  type JobEvent,
  type JobEventPayload,
} from "./job-events";
import { executeWithRetry } from "./worker";

afterEach(() => {
  clearJobEvents();
});

function collect(): {
  events: Array<{ event: JobEvent; payload: JobEventPayload }>;
  stop: () => void;
} {
  const events: Array<{ event: JobEvent; payload: JobEventPayload }> = [];
  const unsubs = (
    ["processing", "retrying", "processed", "failed"] as const
  ).map((event) =>
    onJobEvent(event, (payload) => {
      events.push({ event, payload });
    })
  );
  return {
    events,
    stop: () => {
      for (const off of unsubs) off();
    },
  };
}

describe("job events", () => {
  test("success emits processing → processed", async () => {
    const { events, stop } = collect();
    const job = defineJob({ handler: async () => 42 });
    const outcome = await executeWithRetry(job, undefined, {
      sleeper: async () => undefined,
    });
    expect(outcome.ok).toBe(true);
    expect(events.map((entry) => entry.event)).toEqual([
      "processing",
      "processed",
    ]);
    const processed = events[1]?.payload;
    expect(processed?.result).toBe(42);
    expect(processed?.attempt).toBe(1);
    expect(typeof processed?.id).toBe("string");
    stop();
  });

  test("retries emit retrying with the delay; exhaustion emits failed", async () => {
    const { events, stop } = collect();
    let calls = 0;
    const job = defineJob({
      tries: 2,
      backoff: "fixed",
      backoffMs: 25,
      jitter: false,
      handler: async () => {
        calls += 1;
        throw new Error("boom");
      },
    });
    const outcome = await executeWithRetry(job, undefined, {
      sleeper: async () => undefined,
      random: () => 0,
    });
    expect(outcome.ok).toBe(false);
    expect(calls).toBe(2);
    expect(events.map((entry) => entry.event)).toEqual([
      "processing",
      "retrying",
      "processing",
      "failed",
    ]);
    expect(events[1]?.payload.delayMs).toBe(25);
    expect(events[3]?.payload.error).toBeInstanceOf(Error);
    stop();
  });

  test("dispatchSync emits too", async () => {
    const { events, stop } = collect();
    await dispatchSync(defineJob({ handler: async () => "x" }), undefined);
    expect(events.map((entry) => entry.event)).toEqual([
      "processing",
      "processed",
    ]);
    stop();
  });

  test("offJobEvent unsubscribes; throwing handlers never break execution", async () => {
    const seen: string[] = [];
    const good = (): void => {
      seen.push("good");
    };
    const bad = (): void => {
      throw new Error("handler boom");
    };
    const offGood = onJobEvent("processed", good);
    onJobEvent("processed", bad);
    await emitJobEvent("processed", {
      job: defineJob({ handler: async () => undefined }),
      id: "i",
      queue: "q",
      attempt: 1,
    });
    expect(seen).toEqual(["good"]);
    offGood();
    offJobEvent("processed", bad);
    await emitJobEvent("processed", {
      job: defineJob({ handler: async () => undefined }),
      id: "i",
      queue: "q",
      attempt: 1,
    });
    expect(seen).toEqual(["good"]);
  });
});
