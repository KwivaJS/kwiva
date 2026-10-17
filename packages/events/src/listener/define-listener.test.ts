// defineListener unit tests — auto-subscription, gates, failure hooks.

import { describe, expect, test } from "bun:test";

import { KwivaError } from "@kwiva/core";

import { defineEvent } from "../event/define-event";
import { defineListener } from "./define-listener";

type MessagePosted = {
  roomId: string;
  messageId: string;
};

function postedEvent() {
  return defineEvent<MessagePosted>({});
}

describe("defineListener", () => {
  test("auto-subscribes: emit reaches handle with the payload", async () => {
    const MessagePostedEvent = postedEvent();
    const received: MessagePosted[] = [];
    defineListener({
      on: MessagePostedEvent,
      handle: (data) => {
        received.push(data);
      },
    });
    await MessagePostedEvent.emit({ roomId: "r", messageId: "m" });
    expect(received).toEqual([{ roomId: "r", messageId: "m" }]);
  });

  test("shouldHandle false skips handle", async () => {
    const MessagePostedEvent = postedEvent();
    let calls = 0;
    defineListener({
      on: MessagePostedEvent,
      shouldHandle: (data) => data.roomId !== "muted",
      handle: () => {
        calls += 1;
      },
    });
    await MessagePostedEvent.emit({ roomId: "muted", messageId: "m" });
    expect(calls).toBe(0);
    await MessagePostedEvent.emit({ roomId: "live", messageId: "m" });
    expect(calls).toBe(1);
  });

  test("handle failure calls failed, still surfaces, siblings run", async () => {
    const MessagePostedEvent = postedEvent();
    const failures: Array<{ data: MessagePosted; error: unknown }> = [];
    let siblingRan = false;
    defineListener({
      on: MessagePostedEvent,
      handle: () => {
        throw new Error("boom");
      },
      failed: (data, error) => {
        failures.push({ data, error });
      },
    });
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
    listener.unsubscribe();
    await MessagePostedEvent.emit({ roomId: "r", messageId: "m" });
    expect(calls).toBe(0);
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
    listener.unsubscribe();
  });

  test("queue is undefined when not configured", () => {
    const MessagePostedEvent = postedEvent();
    const listener = defineListener({
      on: MessagePostedEvent,
      handle: () => {},
    });
    expect(listener.queue).toBeUndefined();
    listener.unsubscribe();
  });
});
