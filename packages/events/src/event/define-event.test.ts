// defineEvent unit tests — in-process delivery, broadcast derivation, identity.

import { describe, expect, test } from "bun:test";

import { KwivaError } from "@kwiva/core";

import { defineEvent } from "./define-event";

type MessagePosted = {
  roomId: string;
  messageId: string;
};

describe("defineEvent", () => {
  test("delivers emitted payloads to subscribed listeners", async () => {
    const MessagePostedEvent = defineEvent<MessagePosted>({
      listeners: ["send-webhook"],
    });
    const received: MessagePosted[] = [];
    MessagePostedEvent.on("send-webhook", (data) => {
      received.push(data);
    });
    await MessagePostedEvent.emit({ roomId: "room-1", messageId: "msg-1" });
    expect(received).toEqual([{ roomId: "room-1", messageId: "msg-1" }]);
  });

  test("fans out to every subscriber regardless of listener name", async () => {
    const MessagePostedEvent = defineEvent<MessagePosted>({});
    const calls: string[] = [];
    MessagePostedEvent.on("send-webhook", () => {
      calls.push("webhook");
    });
    MessagePostedEvent.on("update-stats", async () => {
      calls.push("stats");
    });
    await MessagePostedEvent.emit({ roomId: "r", messageId: "m" });
    expect(calls.sort()).toEqual(["stats", "webhook"]);
  });

  test("derives the broadcast channel from the payload", () => {
    const MessagePostedEvent = defineEvent<MessagePosted>({
      broadcast: (e) => `chat.${e.roomId}`,
    });
    expect(
      MessagePostedEvent.channelFor({ roomId: "room-7", messageId: "m" })
    ).toBe("chat.room-7");
  });

  test("channelFor is undefined when no broadcast is configured", () => {
    const MessagePostedEvent = defineEvent<MessagePosted>({});
    expect(
      MessagePostedEvent.channelFor({ roomId: "r", messageId: "m" })
    ).toBeUndefined();
  });

  test("const reference is the identity — no string name, isolated registries", async () => {
    const MessagePostedEvent = defineEvent<MessagePosted>({});
    const DuplicateEvent = defineEvent<MessagePosted>({});
    expect(MessagePostedEvent).not.toBe(DuplicateEvent);
    expect("name" in MessagePostedEvent).toBe(false);

    const received: MessagePosted[] = [];
    MessagePostedEvent.on("send-webhook", (data) => {
      received.push(data);
    });
    await DuplicateEvent.emit({ roomId: "r", messageId: "m" });
    expect(received).toEqual([]);
    await MessagePostedEvent.emit({ roomId: "r", messageId: "m" });
    expect(received).toHaveLength(1);
  });

  test("unsubscribe stops delivery", async () => {
    const MessagePostedEvent = defineEvent<MessagePosted>({});
    let calls = 0;
    const off = MessagePostedEvent.on("send-webhook", () => {
      calls += 1;
    });
    off();
    await MessagePostedEvent.emit({ roomId: "r", messageId: "m" });
    expect(calls).toBe(0);
  });

  test("queued is accepted with pass-through behavior (still in-process)", async () => {
    const MessagePostedEvent = defineEvent<MessagePosted>({ queued: true });
    expect(MessagePostedEvent.queued).toBe(true);
    const received: MessagePosted[] = [];
    MessagePostedEvent.on("send-webhook", (data) => {
      received.push(data);
    });
    await MessagePostedEvent.emit({ roomId: "r", messageId: "m" });
    expect(received).toHaveLength(1);
  });

  test("a failing listener surfaces as KwivaError without blocking siblings", async () => {
    const MessagePostedEvent = defineEvent<MessagePosted>({});
    let siblingRan = false;
    MessagePostedEvent.on("bad-listener", () => {
      throw new Error("boom");
    });
    MessagePostedEvent.on("good-listener", () => {
      siblingRan = true;
    });
    const err = await MessagePostedEvent.emit({
      roomId: "r",
      messageId: "m",
    }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(KwivaError);
    expect((err as KwivaError).code).toBe("INTERNAL");
    expect(siblingRan).toBe(true);
  });
});
