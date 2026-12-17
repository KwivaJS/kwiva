// Queue engine tests — memory implementation (async contract, leases).

import { describe, expect, test } from "bun:test";

import { defineJob } from "./job";
import { createMemoryQueue } from "./queue";

function stubJob(queue = "default"): ReturnType<typeof defineJob> {
  return defineJob({ queue, handler: async () => "ok" });
}

describe("createMemoryQueue", () => {
  test("enqueue stamps an id and reports size", async () => {
    const engine = createMemoryQueue();
    const record = await engine.enqueue({
      job: stubJob(),
      input: undefined,
      queue: "default",
      runAt: 1000,
      attempts: 0,
      enqueuedAt: 1000,
    });
    expect(typeof record.id).toBe("string");
    expect(await engine.size()).toBe(1);
    expect(await engine.size("default")).toBe(1);
    expect(await engine.size("other")).toBe(0);
  });

  test("due returns only runnable records, oldest first", async () => {
    const engine = createMemoryQueue();
    await engine.enqueue({
      job: stubJob(),
      input: "late",
      queue: "default",
      runAt: 2000,
      attempts: 0,
      enqueuedAt: 1000,
    });
    await engine.enqueue({
      job: stubJob(),
      input: "early",
      queue: "default",
      runAt: 1000,
      attempts: 0,
      enqueuedAt: 900,
    });
    await engine.enqueue({
      job: stubJob(),
      input: "future",
      queue: "default",
      runAt: 5000,
      attempts: 0,
      enqueuedAt: 1000,
    });
    const due = await engine.due(2000);
    expect(due.map((record) => record.input)).toEqual(["early", "late"]);
  });

  test("due filters by named queue", async () => {
    const engine = createMemoryQueue();
    await engine.enqueue({
      job: stubJob("mail"),
      input: "m",
      queue: "mail",
      runAt: 0,
      attempts: 0,
      enqueuedAt: 0,
    });
    await engine.enqueue({
      job: stubJob(),
      input: "d",
      queue: "default",
      runAt: 0,
      attempts: 0,
      enqueuedAt: 0,
    });
    expect((await engine.due(0, "mail")).map((record) => record.input)).toEqual(
      ["m"]
    );
    expect((await engine.due(0)).length).toBe(2);
  });

  test("ack drops a record; fail moves it to failures", async () => {
    const engine = createMemoryQueue({ now: () => 777 });
    const one = await engine.enqueue({
      job: Job(),
      input: 1,
      queue: "default",
      runAt: 0,
      enqueuedAt: 0,
      attempts: 0,
    });
    const two = await engine.enqueue({
      job: Job(),
      input: 2,
      queue: "default",
      runAt: 0,
      enqueuedAt: 0,
      attempts: 0,
    });
    await engine.ack(one.id);
    expect(await engine.size()).toBe(1);
    await engine.fail(two.id, new Error("boom"));
    expect(await engine.size()).toBe(0);
    expect(engine.failures().length).toBe(1);
    expect(engine.failures()[0]?.failedAt).toBe(777);
    await engine.fail("missing", new Error("no-op"));
    expect(engine.failures().length).toBe(1);
  });

  test("clear empties pending and failures", async () => {
    const engine = createMemoryQueue();
    const record = await engine.enqueue({
      job: Job(),
      input: 1,
      queue: "default",
      runAt: 0,
      enqueuedAt: 0,
      attempts: 0,
    });
    await engine.fail(record.id, new Error("x"));
    await engine.clear();
    expect(await engine.size()).toBe(0);
    expect(engine.failures()).toEqual([]);
  });
});

function Job(): ReturnType<typeof defineJob> {
  return defineJob({ handler: async () => "ok" });
}

describe("memory engine leases", () => {
  test("lease hides a record until the lease expires", async () => {
    let now = 1_000;
    const engine = createMemoryQueue({ now: () => now });
    const queued = await engine.enqueue({
      job: Job(),
      input: "x",
      queue: "default",
      runAt: 0,
      attempts: 0,
      enqueuedAt: 0,
    });
    const leased = await engine.lease(undefined, 10, 100);
    expect(leased.map((record) => record.id)).toEqual([queued.id]);
    expect(leased[0]?.leaseExpiresAt).toBe(1_100);
    // Hidden from due and from a second lease while held.
    expect(await engine.due(now)).toEqual([]);
    expect(await engine.lease(undefined, 10, 100)).toEqual([]);
    // Expiry: redelivered with the lost attempt recorded.
    now = 1_101;
    const redelivered = await engine.lease(undefined, 10, 100);
    expect(redelivered.map((record) => record.id)).toEqual([queued.id]);
    expect(redelivered[0]?.attempts).toBe(1);
  });

  test("heartbeat extends the lease; an expired lease refuses it", async () => {
    let now = 0;
    const engine = createMemoryQueue({ now: () => now });
    const queued = await engine.enqueue({
      job: Job(),
      input: "x",
      queue: "default",
      runAt: 0,
      attempts: 0,
      enqueuedAt: 0,
    });
    await engine.lease(undefined, 1, 100);
    now = 90;
    expect(await engine.heartbeat(queued.id, 100)).toBe(true);
    now = 150;
    // Extended to 190, still live.
    expect(await engine.lease(undefined, 1, 100)).toEqual([]);
    now = 191;
    expect(await engine.heartbeat(queued.id, 100)).toBe(false);
    expect((await engine.lease(undefined, 1, 100)).length).toBe(1);
  });

  test("fail with a retry delay requeues; terminal fail records the error", async () => {
    let now = 500;
    const engine = createMemoryQueue({ now: () => now });
    const queued = await engine.enqueue({
      job: Job(),
      input: "x",
      queue: "default",
      runAt: 0,
      attempts: 0,
      enqueuedAt: 0,
    });
    await engine.lease(undefined, 1, 100);
    await engine.fail(queued.id, new Error("retry me"), { retryAfterMs: 250 });
    expect(await engine.size()).toBe(1);
    expect(await engine.due(now)).toEqual([]);
    now = 750;
    const [retried] = await engine.due(now);
    expect(retried?.attempts).toBe(1);
    await engine.lease([], 1, 100); // no queues: nothing claimed
    await engine.lease(undefined, 1, 100);
    await engine.fail(retried?.id ?? "", new Error("terminal"));
    expect(await engine.size()).toBe(0);
    expect(engine.failures().length).toBe(1);
  });

  test("separate engines never share state", async () => {
    const first = createMemoryQueue();
    const second = createMemoryQueue();
    const record = await first.enqueue({
      job: Job(),
      input: "only-first",
      queue: "default",
      runAt: 0,
      attempts: 0,
      enqueuedAt: 0,
    });
    expect(await second.size()).toBe(0);
    expect(await second.has(record.id)).toBe(false);
    expect(await first.has(record.id)).toBe(true);
  });
});
