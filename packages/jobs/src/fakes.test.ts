// fakeQueue tests — dispatch recorder assertions.

import { afterEach, describe, expect, test } from "bun:test";

import { defineJob } from "./define-job";
import type { StandardSchema } from "./define-job";
import { dispatch } from "./dispatch";
import { fakeQueue } from "./fakes";
import { createMemoryQueue } from "./queue";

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

const tracked: Array<{ restore: () => void }> = [];

afterEach(() => {
  for (const fake of tracked.splice(0)) fake.restore();
});

describe("fakeQueue", () => {
  test("records dispatches and asserts them", async () => {
    const fake = fakeQueue();
    tracked.push(fake);
    const WelcomeJob = defineJob({
      input: stringSchema(),
      handler: async (name: string) => name,
    });
    const OtherJob = defineJob({ handler: async () => "other" });

    const id = await dispatch(WelcomeJob, "ada");
    expect(id).toBe("fake-1");
    fake.assertDispatched(WelcomeJob);
    fake.assertDispatched(WelcomeJob, (input) => input === "ada");
    fake.assertDispatchedCount(1);
    fake.assertNotDispatched(OtherJob);
    expect(fake.dispatched.length).toBe(1);
  });

  test("assertNothingDispatched passes on a fresh fake", () => {
    const fake = fakeQueue();
    tracked.push(fake);
    fake.assertNothingDispatched();
  });

  test("failing assertions throw descriptive errors", async () => {
    const fake = fakeQueue();
    tracked.push(fake);
    const MissingJob = defineJob({ handler: async () => "x" });
    expect(() => fake.assertDispatched(MissingJob)).toThrow(
      "to have been dispatched"
    );
    await dispatch(MissingJob, undefined);
    expect(() => fake.assertNothingDispatched()).toThrow(
      "nothing to have been dispatched"
    );
    expect(() => fake.assertDispatchedCount(2)).toThrow("expected 2");
    expect(() => fake.assertNotDispatched(MissingJob)).toThrow(
      "not to have been dispatched"
    );
  });

  test("faked dispatch still validates input", async () => {
    const fake = fakeQueue();
    tracked.push(fake);
    const StrictJob = defineJob({
      input: stringSchema(),
      handler: async (value: string) => value,
    });
    await expect(dispatch(StrictJob, 42 as unknown as string)).rejects.toThrow(
      "expected string"
    );
    fake.assertNothingDispatched();
  });

  test("restore hands dispatch back to the real engine", async () => {
    const engine = createMemoryQueue();
    const fake = fakeQueue();
    const RealJob = defineJob({ handler: async () => "real" });
    await dispatch(RealJob, undefined);
    expect(engine.size()).toBe(0);
    fake.restore();
    await dispatch(RealJob, undefined, { engine });
    expect(engine.size()).toBe(1);
    fake.restore(); // idempotent
  });
});
