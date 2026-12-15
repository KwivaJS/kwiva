// SchedulerStore + distributed scheduler tests: slot claims, shared overlap
// locks, and the missed-run policy.

import { describe, expect, test } from "bun:test";

import { defineTask } from "./job";
import { createMemoryQueue } from "./queue";
import {
  createMemorySchedulerStore,
  startScheduler,
  taskId,
  withoutOverlapping,
} from "./schedule";
import { startWorker } from "./worker";

function settle(ms = 50): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

// Monday 2026-10-12 09:00 local.
const NOW = new Date(2026, 9, 12, 9, 0, 0);
const LATER = new Date(NOW.getTime() + 60_000);
const MUCH_LATER = new Date(NOW.getTime() + 120_000);

describe("createMemorySchedulerStore", () => {
  test("claim admits one caller per task and slot", async () => {
    const store = createMemorySchedulerStore();
    expect(await store.claim("a", 10)).toBe(true);
    expect(await store.claim("a", 10)).toBe(false);
    expect(await store.claim("a", 11)).toBe(true);
    expect(await store.claim("b", 10)).toBe(true);
  });

  test("markRun records the last run timestamp", async () => {
    const store = createMemorySchedulerStore();
    expect(await store.lastRun("a")).toBeUndefined();
    await store.markRun("a", 10, 600_000);
    expect(await store.lastRun("a")).toBe(600_000);
  });

  test("tryLock excludes until unlock or ttl expiry", async () => {
    const store = createMemorySchedulerStore();
    expect(await store.tryLock("k", 60_000)).toBe(true);
    expect(await store.tryLock("k", 60_000)).toBe(false);
    await store.unlock("k");
    expect(await store.tryLock("k", 60_000)).toBe(true);
    await store.unlock("k");
    // A zero TTL is already expired for the next caller.
    expect(await store.tryLock("k", 0)).toBe(true);
    expect(await store.tryLock("k", 0)).toBe(true);
  });
});

describe("taskId", () => {
  test("derives from index, schedule and description", () => {
    const First = defineTask({
      schedule: "* * * * *",
      description: "first",
      handler: async () => 1,
    });
    const Second = defineTask({
      schedule: "* * * * *",
      description: "second",
      handler: async () => 2,
    });
    expect(taskId(First, 0)).toBe(taskId(First, 0));
    expect(taskId(First, 0)).not.toBe(taskId(Second, 0));
    expect(taskId(First, 0)).not.toBe(taskId(First, 1));
  });
});

describe("distributed scheduler state", () => {
  test("two schedulers sharing a store dispatch once per slot", async () => {
    const engine = createMemoryQueue();
    const store = createMemorySchedulerStore();
    const Task = defineTask({
      schedule: "* * * * *",
      handler: async () => "run",
    });
    const first = startScheduler({ tasks: [Task], engine, store });
    const second = startScheduler({ tasks: [Task], engine, store });
    try {
      expect((await first.tick(NOW)).dispatched).toEqual([Task]);
      expect((await second.tick(NOW)).dispatched).toEqual([]);
      expect(await engine.size()).toBe(1);
    } finally {
      first.stop();
      second.stop();
    }
  });

  test("different slots both run", async () => {
    const engine = createMemoryQueue();
    const store = createMemorySchedulerStore();
    const Task = defineTask({
      schedule: "* * * * *",
      handler: async () => "run",
    });
    const first = startScheduler({ tasks: [Task], engine, store });
    const second = startScheduler({ tasks: [Task], engine, store });
    try {
      await first.tick(NOW);
      await second.tick(LATER);
      expect(await engine.size()).toBe(2);
    } finally {
      first.stop();
      second.stop();
    }
  });

  test("overlap lock is shared across schedulers until the run settles", async () => {
    const engine = createMemoryQueue();
    const store = createMemorySchedulerStore();
    let release: (() => void) | undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const Task = withoutOverlapping(
      defineTask({
        schedule: "* * * * *",
        handler: async () => {
          await gate;
        },
      })
    );
    const first = startScheduler({ tasks: [Task], engine, store });
    const second = startScheduler({ tasks: [Task], engine, store });
    try {
      expect((await first.tick(NOW)).dispatched).toEqual([Task]);
      // A different slot, but the first run still holds the shared lock.
      expect((await second.tick(LATER)).dispatched).toEqual([]);

      const worker = startWorker({ engine, pollMs: 5 });
      await settle();
      release?.();
      await settle();
      await worker.stop();

      expect((await second.tick(MUCH_LATER)).dispatched).toEqual([Task]);
    } finally {
      release?.();
      first.stop();
      second.stop();
    }
  });

  test("dispatch failure releases the shared overlap lock", async () => {
    const base = createMemoryQueue();
    let enqueues = 0;
    const broken = {
      ...base,
      enqueue: (): never => {
        enqueues += 1;
        throw new Error("queue down");
      },
    };
    const store = createMemorySchedulerStore();
    const Task = withoutOverlapping(
      defineTask({
        schedule: "* * * * *",
        handler: async () => "locked",
      })
    );
    const first = startScheduler({ tasks: [Task], engine: broken, store });
    const second = startScheduler({ tasks: [Task], engine: broken, store });
    try {
      expect((await first.tick(NOW)).dispatched).toEqual([]);
      // The next slot retries: the failed dispatch released the shared lock.
      expect((await second.tick(LATER)).dispatched).toEqual([]);
      expect(enqueues).toBe(2);
    } finally {
      first.stop();
      second.stop();
    }
  });
});

describe("missedRunPolicy", () => {
  // Monday 10:00: the daily 09:00 task is off-schedule.
  const TEN_AM = new Date(2026, 9, 12, 10, 0, 0);
  const YESTERDAY_NINE = new Date(2026, 9, 11, 9, 0, 0).getTime();

  test("skip (default) does not replay a missed slot", async () => {
    const engine = createMemoryQueue();
    const store = createMemorySchedulerStore();
    const DailyTask = defineTask({
      schedule: "0 9 * * *",
      handler: async () => "daily",
    });
    await store.markRun(taskId(DailyTask, 0), 0, YESTERDAY_NINE);
    const scheduler = startScheduler({ tasks: [DailyTask], engine, store });
    try {
      expect((await scheduler.tick(TEN_AM)).dispatched).toEqual([]);
      expect(await engine.size()).toBe(0);
    } finally {
      scheduler.stop();
    }
  });

  test("catch-up-one runs once after a missed due slot, even off-schedule", async () => {
    const engine = createMemoryQueue();
    const store = createMemorySchedulerStore();
    const DailyTask = defineTask({
      schedule: "0 9 * * *",
      handler: async () => "daily",
    });
    await store.markRun(taskId(DailyTask, 0), 0, YESTERDAY_NINE);
    const scheduler = startScheduler({
      tasks: [DailyTask],
      engine,
      store,
      missedRunPolicy: "catch-up-one",
    });
    try {
      expect((await scheduler.tick(TEN_AM)).dispatched).toEqual([DailyTask]);
      // Same minute: the catch-up slot is already claimed.
      expect((await scheduler.tick(TEN_AM)).dispatched).toEqual([]);
      // Next minute: the run is now recent, so no second catch-up.
      expect(
        (await scheduler.tick(new Date(TEN_AM.getTime() + 60_000))).dispatched
      ).toEqual([]);
      expect(await engine.size()).toBe(1);
    } finally {
      scheduler.stop();
    }
  });

  test("catch-up-one leaves a task that never ran alone", async () => {
    const engine = createMemoryQueue();
    const store = createMemorySchedulerStore();
    const DailyTask = defineTask({
      schedule: "0 9 * * *",
      handler: async () => "daily",
    });
    const scheduler = startScheduler({
      tasks: [DailyTask],
      engine,
      store,
      missedRunPolicy: "catch-up-one",
    });
    try {
      expect((await scheduler.tick(TEN_AM)).dispatched).toEqual([]);
    } finally {
      scheduler.stop();
    }
  });

  test("catch-up-one does not double-run a task that is due now", async () => {
    const engine = createMemoryQueue();
    const store = createMemorySchedulerStore();
    const EveryMinuteTask = defineTask({
      schedule: "* * * * *",
      handler: async () => "tick",
    });
    const oldRun = NOW.getTime() - 600_000;
    await store.markRun(taskId(EveryMinuteTask, 0), 0, oldRun);
    const scheduler = startScheduler({
      tasks: [EveryMinuteTask],
      engine,
      store,
      missedRunPolicy: "catch-up-one",
    });
    try {
      expect((await scheduler.tick(NOW)).dispatched).toEqual([
        EveryMinuteTask,
      ]);
      expect(await engine.size()).toBe(1);
    } finally {
      scheduler.stop();
    }
  });
});
