// defineListener unit tests — inert definition, discovery mounting, gates,
// failure hooks, context injection, patterns, priority and queue driver.

import { describe, expect, test } from "bun:test";

import { createAppContext, createLogger, KwivaError } from "@kwivajs/core";

import { createEventBus, type EventBus } from "../bus";
import { defineEvent } from "../event/define-event";
import { defineListener, type KwivaListener } from "./define-listener";
import { setListenerQueueDriver, type QueuedListenerJob } from "./queue-driver";

type MessagePosted = {
  roomId: string;
  messageId: string;
};

function postedEvent() {
  return defineEvent<MessagePosted>({});
}

function mount<T extends Record<string, unknown>>(
  listener: KwivaListener<T>,
  name = "TestListener"
): EventBus {
  const bus = createEventBus();
  const ctx = createAppContext({}, {}, {}, {}, {}, createLogger());
  listener.attach(bus, { ctx, name });
  return bus;
}

describe("defineListener discovery mounting", () => {
  test("is inert until mounted, then handles emitted payloads", async () => {
    const MessagePostedEvent = postedEvent();
    const received: MessagePosted[] = [];
    const listener = defineListener({
      on: MessagePostedEvent,
      handle: (data) => {
        received.push(data);
      },
    });
    await MessagePostedEvent.emit({ roomId: "r", messageId: "m" });
    expect(received).toEqual([]);
    mount(listener);
    await MessagePostedEvent.emit({ roomId: "r", messageId: "m" });
    expect(received).toEqual([{ roomId: "r", messageId: "m" }]);
    expect(listener.attached).toBe(true);
    expect(listener.name).toBe("TestListener");
  });

  test("shouldHandle false skips handle", async () => {
    const MessagePostedEvent = postedEvent();
    let calls = 0;
    const listener = defineListener({
      on: MessagePostedEvent,
      shouldHandle: (data) => data.roomId !== "muted",
      handle: () => {
        calls += 1;
      },
    });
    mount(listener);
    await MessagePostedEvent.emit({ roomId: "muted", messageId: "m" });
    expect(calls).toBe(0);
    await MessagePostedEvent.emit({ roomId: "live", messageId: "m" });
    expect(calls).toBe(1);
  });

  test("handle failure calls failed, still surfaces, siblings run", async () => {
    const MessagePostedEvent = postedEvent();
    const failures: Array<{ data: MessagePosted; error: unknown }> = [];
    let siblingRan = false;
    const listener = defineListener({
      on: MessagePostedEvent,
      handle: () => {
        throw new Error("boom");
      },
      failed: (data, error) => {
        failures.push({ data, error });
      },
    });
    mount(listener);
    MessagePostedEvent.on("sibling", () => {
      siblingRan = true;
    });
    const err = await MessagePostedEvent.emit({
      roomId: "r",
      messageId: "m",
    }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(KwivaError);
    expect(failures).toHaveLength(1);
    expect(failures[0]?.data).toEqual({ roomId: "r", messageId: "m" });
    expect(String((failures[0]?.error as Error)?.message ?? "")).toContain(
      "boom"
    );
    expect(siblingRan).toBe(true);
  });

  test("unsubscribe stops delivery", async () => {
    const MessagePostedEvent = postedEvent();
    let calls = 0;
    const listener = defineListener({
      on: MessagePostedEvent,
      handle: () => {
        calls += 1;
      },
    });
    mount(listener);
    listener.unsubscribe();
    await MessagePostedEvent.emit({ roomId: "r", messageId: "m" });
    expect(calls).toBe(0);
    expect(listener.attached).toBe(false);
  });

  test("exposes event identity and queue metadata", () => {
    const MessagePostedEvent = postedEvent();
    const listener = defineListener({
      on: MessagePostedEvent,
      handle: () => {},
      queue: { tries: 3, backoff: "exponential", delayMs: 1000 },
    });
    expect(listener.event).toBe(MessagePostedEvent);
    expect(listener.queue).toEqual({
      tries: 3,
      backoff: "exponential",
      delayMs: 1000,
    });
  });

  test("queue is undefined when not configured", () => {
    const listener = defineListener({
      on: postedEvent(),
      handle: () => {},
    });
    expect(listener.queue).toBeUndefined();
  });
});

describe("defineListener context and patterns", () => {
  test("handler receives const name and app context", async () => {
    const MessagePostedEvent = postedEvent();
    const seen: string[] = [];
    const listener = defineListener({
      on: MessagePostedEvent,
      handle: (_data, context) => {
        seen.push(`${context.name}:${context.ctx !== undefined}`);
      },
    });
    mount(listener, "NotifyTeamListener");
    await MessagePostedEvent.emit({ roomId: "r", messageId: "m" });
    expect(seen).toEqual(["NotifyTeamListener:true"]);
  });

  test("pattern listeners fire through the bus catalog", async () => {
    const MessagePostedEvent = postedEvent();
    const bus = createEventBus();
    bus.register(MessagePostedEvent, "todo.created");
    const seen: string[] = [];
    const listener = defineListener({
      on: "todo.*",
      handle: (data, context) => {
        seen.push(`${context.source}:${data.messageId}`);
      },
    });
    listener.attach(bus, {
      ctx: createAppContext({}, {}, {}, {}, {}, createLogger()),
      name: "PatternListener",
    });
    await bus.emit(MessagePostedEvent, { roomId: "r", messageId: "m" });
    expect(seen).toEqual(["todo.created:m"]);
  });

  test("queued listeners hand a job to the injected driver", async () => {
    const MessagePostedEvent = postedEvent();
    const names: string[] = [];
    const delays: number[] = [];
    const retries: Array<Record<string, unknown>> = [];
    setListenerQueueDriver((job) => {
      names.push(job.name);
      delays.push(job.delayFor(2));
      retries.push({ ...job.retry });
      void job.run();
    });
    try {
      const listener = defineListener({
        on: MessagePostedEvent,
        handle: () => {},
        queue: { tries: 2 },
      });
      mount(listener, "QueuedListener");
      await MessagePostedEvent.emit({ roomId: "r", messageId: "m" });
      expect(names).toEqual(["QueuedListener"]);
      // The driver gets the shared policy, not a private backoff loop.
      expect(retries[0]).toMatchObject({
        maxAttempts: 2,
        delayMs: 1000,
        backoff: "exponential",
        jitter: false,
      });
      expect(delays).toEqual([2000]);
    } finally {
      setListenerQueueDriver(undefined);
    }
  });

  test("a rejecting queue driver surfaces from emit", async () => {
    const MessagePostedEvent = postedEvent();
    setListenerQueueDriver(() => Promise.reject(new Error("enqueue failed")));
    try {
      const listener = defineListener({
        on: MessagePostedEvent,
        handle: () => {},
        queue: {},
      });
      mount(listener, "RejectingListener");
      const error = await MessagePostedEvent.emit({
        roomId: "r",
        messageId: "m",
      }).catch((cause: unknown) => cause);
      expect(error).toBeInstanceOf(KwivaError);
    } finally {
      setListenerQueueDriver(undefined);
    }
  });

  test("the job carries a normalized retry policy", async () => {
    const MessagePostedEvent = postedEvent();
    let captured: QueuedListenerJob | undefined;
    setListenerQueueDriver((job) => {
      captured = job;
      void job.run();
    });
    try {
      const listener = defineListener({
        on: MessagePostedEvent,
        handle: () => {},
        queue: {
          tries: 4,
          backoff: "fixed",
          delayMs: 250,
          maxDelayMs: 500,
          jitter: false,
        },
      });
      mount(listener, "PolicyListener");
      await MessagePostedEvent.emit({ roomId: "r", messageId: "m" });
      expect(captured?.retry).toMatchObject({
        maxAttempts: 4,
        delayMs: 250,
        backoff: "fixed",
        maxDelayMs: 500,
        jitter: false,
      });
      expect(captured?.delayFor(3)).toBe(250);
    } finally {
      setListenerQueueDriver(undefined);
    }
  });

  test("afterCommit waits for the bus transaction hook", async () => {
    const MessagePostedEvent = postedEvent();
    const bus = createEventBus();
    const callbacks: Array<() => void | Promise<void>> = [];
    bus.installTransactionHook((callback) => {
      callbacks.push(callback);
    });
    let calls = 0;
    const listener = defineListener({
      on: MessagePostedEvent,
      afterCommit: true,
      handle: () => {
        calls += 1;
      },
    });
    try {
      listener.attach(bus, {
        ctx: createAppContext({}, {}, {}, {}, {}, createLogger()),
        name: "CommitListener",
      });
      await MessagePostedEvent.emit({ roomId: "r", messageId: "m" });
      expect(calls).toBe(0);
      for (const callback of callbacks) await callback();
      expect(calls).toBe(1);
    } finally {
      bus.dispose();
    }
  });

  test("times out a hung handler and aborts its signal", async () => {
    const MessagePostedEvent = postedEvent();
    let signal: AbortSignal | undefined;
    const listener = defineListener({
      on: MessagePostedEvent,
      timeoutMs: 5,
      handle: (_data, context) => {
        signal = context.signal;
        return new Promise(() => undefined);
      },
    });
    await expect(listener.run({ roomId: "r", messageId: "m" })).rejects.toThrow(
      "timed out"
    );
    expect(signal?.aborted).toBe(true);
  });
});
