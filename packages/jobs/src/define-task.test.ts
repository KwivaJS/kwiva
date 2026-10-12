// defineTask tests — factory and direct invocation.

import { describe, expect, test } from "bun:test";

import { defineTask, runTask } from "./define-task";

describe("defineTask", () => {
  test("applies defaults (manual-only, overlapping allowed)", () => {
    const CleanupTask = defineTask({ handler: async () => "cleaned" });
    expect(CleanupTask.kind).toBe("task");
    expect(CleanupTask.schedule).toBeUndefined();
    expect(CleanupTask.description).toBeUndefined();
    expect(CleanupTask.preventOverlapping).toBe(false);
    expect(Object.isFrozen(CleanupTask)).toBe(true);
  });

  test("honors schedule, description, and overlap guard", () => {
    const NightlyTask = defineTask({
      schedule: "0 2 * * *",
      description: "Nightly cleanup",
      preventOverlapping: true,
      handler: async () => undefined,
    });
    expect(NightlyTask.schedule).toBe("0 2 * * *");
    expect(NightlyTask.description).toBe("Nightly cleanup");
    expect(NightlyTask.preventOverlapping).toBe(true);
  });

  test("rejects a missing handler", () => {
    expect(() =>
      defineTask({ handler: undefined as unknown as () => unknown })
    ).toThrow(TypeError);
  });
});

describe("runTask", () => {
  test("invokes the handler with now + logger and returns its result", async () => {
    const now = new Date(2026, 9, 12, 9, 0, 0);
    const PingTask = defineTask({
      handler: async (ctx) => `pong@${String(ctx.now.getTime())}`,
    });
    expect(await runTask(PingTask, { now })).toBe(
      `pong@${String(now.getTime())}`
    );
  });

  test("fires onSuccess; on failure fires onFailure and rethrows", async () => {
    const events: string[] = [];
    const OkTask = defineTask({
      handler: async () => "fine",
      onSuccess: async () => {
        events.push("success");
      },
      onFailure: async () => {
        events.push("failure");
      },
    });
    await runTask(OkTask);
    expect(events).toEqual(["success"]);

    const BadTask = defineTask({
      handler: async () => {
        throw new Error("task blew up");
      },
      onFailure: async () => {
        events.push("failure");
      },
    });
    await expect(runTask(BadTask)).rejects.toThrow("task blew up");
    expect(events).toEqual(["success", "failure"]);
  });
});
