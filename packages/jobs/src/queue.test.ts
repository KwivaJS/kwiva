// Queue engine tests — memory implementation.

import { describe, expect, test } from "bun:test";

import { defineJob } from "./define-job";
import { createMemoryQueue } from "./queue";

function stubJob(queue = "default"): ReturnType<typeof defineJob> {
  return defineJob({ queue, handler: async () => "ok" });
}

describe("createMemoryQueue", () => {
  test("enqueue stamps an id and reports size", () => {
    const engine = createMemoryQueue();
    const record = engine.enqueue({
      job: stubJob(),
      input: undefined,
      queue: "default",
      runAt: 1000,
      attempts: 0,
      enqueuedAt: 1000,
    });
    expect(typeof record.id).toBe("string");
    expect(engine.size()).toBe(1);
    expect(engine.size("default")).toBe(1);
    expect(engine.size("other")).toBe(0);
  });

  test("due returns only runnable records, oldest first", () => {
    const engine = createMemoryQueue();
    engine.enqueue({
      job: stubJob(),
      input: "late",
      queue: "default",
      runAt: 2000,
      attempts: 0,
      enqueuedAt: 1000,
    });
    engine.enqueue({
      job: stubJob(),
      input: "early",
      queue: "default",
      runAt: 1000,
      attempts: 0,
      enqueuedAt: 900,
    });
    engine.enqueue({
      job: stubJob(),
      input: "future",
      queue: "default",
      runAt: 5000,
      attempts: 0,
      enqueuedAt: 1000,
    });
    const due = engine.due(2000);
    expect(due.map((record) => record.input)).toEqual(["early", "late"]);
  });

  test("due filters by named queue", () => {
    const engine = createMemoryQueue();
    engine.enqueue({
      job: stubJob("mail"),
      input: "m",
      queue: "mail",
      runAt: 0,
      attempts: 0,
      enqueuedAt: 0,
    });
    engine.enqueue({
      job: stubJob(),
      input: "d",
      queue: "default",
      runAt: 0,
      attempts: 0,
      enqueuedAt: 0,
    });
    expect(engine.due(0, "mail").map((record) => record.input)).toEqual(["m"]);
    expect(engine.due(0).length).toBe(2);
  });

  test("ack drops a record; fail moves it to failures", () => {
    const engine = createMemoryQueue({ now: () => 777 });
    const one = engine.enqueue({
      job: stubJob(),
      input: 1,
      queue: "default",
      runAt: 0,
      attempts: 0,
      enqueuedAt: 0,
    });
    const two = engine.enqueue({
      job: stubJob(),
      input: 2,
      queue: "default",
      runAt: 0,
      attempts: 0,
      enqueuedAt: 0,
    });
    engine.ack(one.id);
    expect(engine.size()).toBe(1);
    engine.fail(two.id, new Error("boom"));
    expect(engine.size()).toBe(0);
    expect(engine.failures().length).toBe(1);
    expect(engine.failures()[0]?.failedAt).toBe(777);
    engine.fail("missing", new Error("no-op"));
    expect(engine.failures().length).toBe(1);
  });

  test("clear empties pending and failures", () => {
    const engine = createMemoryQueue();
    const record = engine.enqueue({
      job: stubJob(),
      input: 1,
      queue: "default",
      runAt: 0,
      attempts: 0,
      enqueuedAt: 0,
    });
    engine.fail(record.id, new Error("x"));
    engine.clear();
    expect(engine.size()).toBe(0);
    expect(engine.failures()).toEqual([]);
  });
});
