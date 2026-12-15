// Queued listeners become durable jobs carrying their own retry policy.

import { afterEach, describe, expect, test } from "bun:test";

import {
  createEventEnvelope,
  disposeEventBus,
  getEventBus,
  getListenerQueueDriver,
  installEventBus,
  registerMountedListener,
  type MountedListener,
} from "@kwiva/events";
import { createMemoryQueue, executeJobOnce } from "@kwiva/jobs";

import { composeListenerJobs } from "./listener-jobs";

interface Call {
  readonly data: Record<string, unknown>;
  readonly overrides:
    | { readonly source?: string; readonly envelope?: unknown }
    | undefined;
}

afterEach(() => disposeEventBus());

describe("listener jobs", () => {
  test("a queued listener dispatches a job with its retry policy", async () => {
    installEventBus();
    const calls: Call[] = [];
    const listener: MountedListener = {
      name: "QueuedListener",
      queue: {
        queue: "mail",
        tries: 3,
        backoff: "fixed",
        delayMs: 7,
        maxDelayMs: 70,
        jitter: true,
      },
      run: async (data, overrides) => {
        calls.push({ data, overrides });
      },
    };
    registerMountedListener(getEventBus(), listener);

    const engine = createMemoryQueue();
    const composition = composeListenerJobs(engine);
    const driver = getListenerQueueDriver();
    if (driver === undefined) throw new Error("listener driver not installed");

    const envelope = createEventEnvelope(
      { name: "ticket.created", id: "evt-1" },
      { id: "1" }
    );
    await driver({
      name: "QueuedListener",
      eventName: "ticket.created",
      payload: { id: "1" },
      envelope,
      queue: { queue: "mail" },
      attempt: 1,
      retry: { maxAttempts: 1, delayMs: 0, backoff: "fixed" },
      delayFor: () => 0,
      run: async () => undefined,
    });

    const [record] = await engine.lease(["mail"], 1, 1_000);
    expect(record?.job.tries).toBe(3);
    expect(record?.job.backoff).toBe("fixed");
    expect(record?.job.baseDelayMs).toBe(7);
    expect(record?.job.maxBackoffMs).toBe(70);
    expect(record?.job.jitter).toBe(true);

    await executeJobOnce(record?.job as never, record?.input, {
      id: record?.id as string,
      queue: "mail",
      attempt: 1,
    });
    expect(calls).toHaveLength(1);
    expect(calls[0]?.data).toEqual({ id: "1" });
    expect(calls[0]?.overrides).toMatchObject({
      source: "ticket.created",
      envelope,
    });

    composition.stop();
    expect(getListenerQueueDriver()).toBeUndefined();
  });
});
