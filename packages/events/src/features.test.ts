import { describe, expect, test } from "bun:test";

import {
  createAppContext,
  createLogger,
  runWithAfterResponse,
} from "@kwivajs/core";

import { createEventBus, type MountableListener } from "./bus";
import { defineEvent } from "./event/define-event";
import { defineListener } from "./listener/define-listener";
import { defineSubscriber, onEvent } from "./subscriber/define-subscriber";

function mount(unit: MountableListener, name: string): void {
  const ctx = createAppContext({}, {}, {}, {}, {}, createLogger());
  unit.attach(createEventBus(), { ctx, name });
}

describe("queued events", () => {
  test("defer subscribers until the response scope drains", async () => {
    const DeliveredEvent = defineEvent<{ id: string }>({ queued: true });
    const seen: string[] = [];
    const unsubscribe = DeliveredEvent.on("probe", (data) => {
      seen.push(data.id);
    });
    await runWithAfterResponse(async () => {
      await DeliveredEvent.emit({ id: "a" });
      expect(seen).toEqual([]);
    });
    expect(seen).toEqual(["a"]);
    unsubscribe();
  });

  test("sync events still await handlers", async () => {
    const DeliveredEvent = defineEvent<{ id: string }>();
    const seen: string[] = [];
    DeliveredEvent.on("probe", async (data) => {
      await Promise.resolve();
      seen.push(data.id);
    });
    await DeliveredEvent.emit({ id: "b" });
    expect(seen).toEqual(["b"]);
  });
});

describe("queued listeners", () => {
  test("without a queue driver the listener runs once in-process", async () => {
    const DeliveredEvent = defineEvent<{ id: string }>();
    let attempts = 0;
    const listener = defineListener({
      on: DeliveredEvent,
      queue: { tries: 2, backoff: "fixed" },
      handle: () => {
        attempts += 1;
        if (attempts === 1) throw new Error("transient");
      },
    });
    mount(listener, "QueuedListener");
    await runWithAfterResponse(async () => {
      await DeliveredEvent.emit({ id: "c" });
      expect(attempts).toBe(0);
    });
    // One attempt: retries belong to the jobs runtime, not events.
    expect(attempts).toBe(1);
  });
});

describe("subscribers", () => {
  test("attach to several events and detach once", async () => {
    const CreatedEvent = defineEvent<{ id: string }>();
    const UpdatedEvent = defineEvent<{ id: string }>();
    const calls: string[] = [];
    const subscriber = defineSubscriber({
      name: "audit",
      events: [
        onEvent(CreatedEvent, (data) => {
          calls.push(`created:${data.id}`);
        }),
        onEvent(UpdatedEvent, (data) => {
          calls.push(`updated:${data.id}`);
        }),
      ],
    });
    mount(subscriber, "AuditSubscriber");
    await CreatedEvent.emit({ id: "1" });
    await UpdatedEvent.emit({ id: "2" });
    expect(calls).toEqual(["created:1", "updated:2"]);
    subscriber.unsubscribe();
    await CreatedEvent.emit({ id: "3" });
    expect(calls).toEqual(["created:1", "updated:2"]);
  });
});
