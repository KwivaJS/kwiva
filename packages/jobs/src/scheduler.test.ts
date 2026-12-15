// Scheduler tests — tick evaluation, queue dispatch, overlap locks.

import { beforeEach, describe, expect, test } from "bun:test";

import { defineJob } from "./job";
import { defineTask } from "./job";
import { dispatch } from "./job";
import { failedJobs, clearFailed } from "./failed";
import { createMemoryQueue } from "./queue";
import { startScheduler, withoutOverlapping } from "./schedule";
import { fakeQueue } from "./testing";
import { startWorker } from "./worker";

function settle(ms = 50): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

// Monday 2026-10-12 09:00 local.
const NOW = new Date(2026, 9, 12, 9, 0, 0);
// Next minute: a fresh scheduler slot (claims are per minute).
const LATER = new Date(NOW.getTime() + 60_000);

beforeEach(() => {
  clearFailed();
});

describe("startScheduler tick", () => {
  test("dispatches due tasks through the queue", async () => {
    const engine = createMemoryQueue();
    const runs: string[] = [];
    const MorningTask = defineTask({
      schedule: "0 9 * * *",
      handler: async () => {
        runs.push("morning");
      },
    });
    const scheduler = startScheduler({ tasks: [MorningTask], engine });
    try {
      const result = await scheduler.tick(NOW);
      expect(result.dispatched).toEqual([MorningTask]);
      expect(result.skipped).toEqual([]);
      expect(await engine.size()).toBe(1);

      const worker = startWorker({ engine, pollMs: 5 });
      await settle();
      await worker.stop();
      expect(runs).toEqual(["morning"]);
      expect(await engine.size()).toBe(0);
    } finally {
      scheduler.stop();
    }
  });

  test("skips tasks that are not due or have no schedule", async () => {
    const engine = createMemoryQueue();
    const EveningTask = defineTask({
      schedule: "0 20 * * *",
      handler: async () => "evening",
    });
    const ManualTask = defineTask({ handler: async () => "manual" });
    const scheduler = startScheduler({
      tasks: [EveningTask, ManualTask],
      engine,
    });
    try {
      const result = await scheduler.tick(NOW);
      expect(result.dispatched).toEqual([]);
      expect(result.skipped).toEqual([EveningTask, ManualTask]);
      expect(await engine.size()).toBe(0);
    } finally {
      scheduler.stop();
    }
  });

  test("skips (not throws) tasks with invalid schedules", async () => {
    const engine = createMemoryQueue();
    const BrokenTask = defineTask({
      schedule: "not a cron",
      handler: async () => "broken",
    });
    const scheduler = startScheduler({ tasks: [BrokenTask], engine });
    try {
      const result = await scheduler.tick(NOW);
      expect(result.dispatched).toEqual([]);
      expect(result.skipped).toEqual([BrokenTask]);
    } finally {
      scheduler.stop();
    }
  });

  test("scheduled tasks are observable via fakeQueue", async () => {
    const HourlyTask = defineTask({
      schedule: "* * * * *",
      handler: async () => "hourly",
    });
    const fake = fakeQueue();
    try {
      const scheduler = startScheduler({ tasks: [HourlyTask] });
      try {
        await scheduler.tick(NOW);
        fake.assertDispatchedCount(1);
      } finally {
        scheduler.stop();
      }
    } finally {
      fake.restore();
    }
    // Sanity: real dispatch still works after restore.
    const engine = createMemoryQueue();
    const ProbeJob = defineJob({ handler: async () => "probe" });
    await dispatch(ProbeJob, undefined, { engine });
    expect(await engine.size()).toBe(1);
  });

  test("fires onSuccess after the worker runs the task", async () => {
    const engine = createMemoryQueue();
    const events: string[] = [];
    const HappyTask = defineTask({
      schedule: "* * * * *",
      handler: async () => "did work",
      onSuccess: async () => {
        events.push("task-success");
      },
    });
    const scheduler = startScheduler({ tasks: [HappyTask], engine });
    try {
      await scheduler.tick(NOW);
      const worker = startWorker({ engine, pollMs: 5 });
      await settle();
      await worker.stop();
      expect(events).toEqual(["task-success"]);
    } finally {
      scheduler.stop();
    }
  });

  test("fires onFailure and records the failure when the task throws", async () => {
    const engine = createMemoryQueue();
    const events: string[] = [];
    const SadTask = defineTask({
      schedule: "* * * * *",
      handler: async () => {
        throw new Error("sad task");
      },
      onFailure: async () => {
        events.push("task-failure");
      },
    });
    const scheduler = startScheduler({ tasks: [SadTask], engine });
    try {
      await scheduler.tick(NOW);
      const worker = startWorker({ engine, pollMs: 5 });
      await settle();
      await worker.stop();
      expect(events).toEqual(["task-failure"]);
      expect(failedJobs().length).toBe(1);
      expect(failedJobs()[0]?.error).toBe("sad task");
    } finally {
      scheduler.stop();
    }
  });
});

describe("withoutOverlapping", () => {
  test("marks a copy; the original is untouched", () => {
    const PlainTask = defineTask({
      schedule: "* * * * *",
      handler: async () => "plain",
    });
    const LockedTask = withoutOverlapping(PlainTask);
    expect(LockedTask.preventOverlapping).toBe(true);
    expect(PlainTask.preventOverlapping).toBe(false);
  });

  test("a second tick skips while the previous run is in flight", async () => {
    const engine = createMemoryQueue();
    let release: (() => void) | undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    let runs = 0;
    const SlowTask = withoutOverlapping(
      defineTask({
        schedule: "* * * * *",
        handler: async () => {
          runs += 1;
          await gate;
        },
      })
    );
    const scheduler = startScheduler({ tasks: [SlowTask], engine });
    try {
      const first = await scheduler.tick(NOW);
      expect(first.dispatched).toEqual([SlowTask]);
      const second = await scheduler.tick(NOW);
      expect(second.dispatched).toEqual([]);
      expect(second.skipped).toEqual([SlowTask]);
      expect(await engine.size()).toBe(1);

      const worker = startWorker({ engine, pollMs: 5 });
      await settle();
      expect(runs).toBe(1);
      release?.();
      await settle();
      await worker.stop();

      const third = await scheduler.tick(LATER);
      expect(third.dispatched).toEqual([SlowTask]);
    } finally {
      release?.();
      scheduler.stop();
    }
  });

  test("plain tasks dispatch once per minute slot (no lock)", async () => {
    const engine = createMemoryQueue();
    const PlainTask = defineTask({
      schedule: "* * * * *",
      handler: async () => "plain",
    });
    const scheduler = startScheduler({ tasks: [PlainTask], engine });
    try {
      await scheduler.tick(NOW);
      await scheduler.tick(NOW);
      expect(await engine.size()).toBe(1);
      await scheduler.tick(LATER);
      expect(await engine.size()).toBe(2);
    } finally {
      scheduler.stop();
    }
  });

  test("releases the overlap lock when dispatch fails", async () => {
    const base = createMemoryQueue();
    let enqueues = 0;
    const broken = {
      ...base,
      enqueue: (): never => {
        enqueues += 1;
        throw new Error("queue down");
      },
    };
    const LockedTask = withoutOverlapping(
      defineTask({
        schedule: "* * * * *",
        handler: async () => "locked",
      })
    );
    const scheduler = startScheduler({ tasks: [LockedTask], engine: broken });
    try {
      expect((await scheduler.tick(NOW)).dispatched).toEqual([]);
      expect((await scheduler.tick(LATER)).dispatched).toEqual([]);
      // The second slot retried: the failed dispatch did not keep the lock.
      expect(enqueues).toBe(2);
    } finally {
      scheduler.stop();
    }
  });
});

describe("scheduler timeZone", () => {
  // 2026-01-15T14:00:00Z is 09:00 in New York (EST).
  const nineInNewYork = new Date("2026-01-15T14:00:00Z");

  test("tick evaluates cron in the zone wall clock", async () => {
    const engine = createMemoryQueue();
    const NineAmTask = defineTask({
      schedule: "0 9 * * *",
      handler: async () => "nine",
    });
    const scheduler = startScheduler({
      tasks: [NineAmTask],
      engine,
      timeZone: "America/New_York",
    });
    try {
      const result = await scheduler.tick(nineInNewYork);
      expect(result.dispatched).toEqual([NineAmTask]);
      // Same instant is 14:00 UTC, not 09:00 — a UTC scheduler skips it.
      const utc = startScheduler({
        tasks: [NineAmTask],
        engine,
        timeZone: "UTC",
      });
      try {
        const missed = await utc.tick(nineInNewYork);
        expect(missed.dispatched).toEqual([]);
      } finally {
        utc.stop();
      }
    } finally {
      scheduler.stop();
    }
  });

  test("invalid zones fail fast at startup", () => {
    expect(() =>
      startScheduler({ tasks: [], timeZone: "Nope/Nowhere" })
    ).toThrow(TypeError);
  });
});
