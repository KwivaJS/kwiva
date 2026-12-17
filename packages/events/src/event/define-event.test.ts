// defineEvent unit tests — in-process delivery, broadcast derivation, identity.

import { describe, expect, test } from "bun:test";

import { KwivaError } from "@kwivajs/core";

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
    // Const identity stays primary; `name` is optional bus metadata only.
    expect(MessagePostedEvent.name).toBeUndefined();
    expect(defineEvent<MessagePosted>({ name: "named" }).name).toBe("named");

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

  test("emitUntil returns the first non-undefined response in order", async () => {
    const MessagePostedEvent = defineEvent<MessagePosted>({});
    const order: string[] = [];
    MessagePostedEvent.on("first", () => {
      order.push("first");
      return undefined;
    });
    MessagePostedEvent.on("second", () => {
      order.push("second");
      return { handled: true };
    });
    MessagePostedEvent.on("third", () => {
      order.push("third");
      return { handled: false };
    });
    const result = await MessagePostedEvent.emitUntil({
      roomId: "r",
      messageId: "m",
    });
    expect(result).toEqual({ handled: true });
    expect(order).toEqual(["first", "second"]);
  });

  test("emitUntil resolves undefined when every handler is void", async () => {
    const MessagePostedEvent = defineEvent<MessagePosted>({});
    MessagePostedEvent.on("only", () => {});
    const result = await MessagePostedEvent.emitUntil({
      roomId: "r",
      messageId: "m",
    });
    expect(result).toBeUndefined();
  });

  test("emitUntil aborts on error without running later handlers", async () => {
    const MessagePostedEvent = defineEvent<MessagePosted>({});
    let laterRan = false;
    MessagePostedEvent.on("bad", () => {
      throw new Error("boom");
    });
    MessagePostedEvent.on("later", () => {
      laterRan = true;
    });
    const err = await MessagePostedEvent.emitUntil({
      roomId: "r",
      messageId: "m",
    }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(KwivaError);
    expect(laterRan).toBe(false);
  });

  test("exposes declarative broadcast config for the http bridge", async () => {
    const MessagePostedEvent = defineEvent<MessagePosted>({
      broadcastOn: [{ private: "chat.r" }, "chat.global"],
      broadcastAs: "MessagePosted",
      broadcastWith: (e) => ({ messageId: e.messageId }),
      broadcastWhen: (e) => e.roomId !== "muted",
    });
    expect(MessagePostedEvent.broadcastOn).toEqual([
      { private: "chat.r" },
      "chat.global",
    ]);
    expect(MessagePostedEvent.broadcastAs).toBe("MessagePosted");
    expect(
      MessagePostedEvent.broadcastWith?.({ roomId: "r", messageId: "m" })
    ).toEqual({ messageId: "m" });
    expect(
      await MessagePostedEvent.broadcastWhen?.({ roomId: "r", messageId: "m" })
    ).toBe(true);
    expect(
      await MessagePostedEvent.broadcastWhen?.({
        roomId: "muted",
        messageId: "m",
      })
    ).toBe(false);
  });

  test("reports every listener failure, not only the first", async () => {
    const MessagePostedEvent = defineEvent<MessagePosted>();
    MessagePostedEvent.on("first", () => {
      throw new Error("first");
    });
    MessagePostedEvent.on("second", async () => {
      throw new Error("second");
    });
    let thirdRan = 0;
    MessagePostedEvent.on("third", () => {
      thirdRan += 1;
    });
    const err = await MessagePostedEvent.emit({
      roomId: "r",
      messageId: "m",
    }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(KwivaError);
    expect(thirdRan).toBe(1);
    const cause = (err as KwivaError).cause;
    expect(cause).toBeInstanceOf(AggregateError);
    expect(
      (cause as AggregateError).errors.map((e) => (e as Error).message)
    ).toEqual(["first", "second"]);
  });

  test("emitIf/emitUnless gate delivery on a boolean", async () => {
    const MessagePostedEvent = defineEvent<MessagePosted>({});
    let calls = 0;
    MessagePostedEvent.on("counter", () => {
      calls += 1;
    });
    await MessagePostedEvent.emitIf(false, { roomId: "r", messageId: "m" });
    await MessagePostedEvent.emitIf(true, { roomId: "r", messageId: "m" });
    await MessagePostedEvent.emitUnless(true, { roomId: "r", messageId: "m" });
    await MessagePostedEvent.emitUnless(false, { roomId: "r", messageId: "m" });
    expect(calls).toBe(2);
  });

  test("schema validates payloads before fan-out", async () => {
    const MessagePostedEvent = defineEvent<MessagePosted>({
      schema: {
        "~standard": {
          version: 1,
          vendor: "test",
          validate: (value: unknown) => {
            const record = value as Record<string, unknown>;
            if (typeof record["roomId"] !== "string") {
              return {
                issues: [{ message: "roomId required", path: ["roomId"] }],
              };
            }
            return { value };
          },
        },
      },
    });
    let calls = 0;
    MessagePostedEvent.on("counter", () => {
      calls += 1;
    });
    await MessagePostedEvent.emit({ roomId: "r", messageId: "m" });
    expect(calls).toBe(1);
    const err = await MessagePostedEvent.emit({
      roomId: 42 as never,
      messageId: "m",
    }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(KwivaError);
    expect((err as KwivaError).code).toBe("VALIDATION");
    expect(
      (err as KwivaError & { fields?: Record<string, unknown> }).fields
    ).toHaveProperty("roomId");
    expect(calls).toBe(1);
  });
});

describe("defineEvent ordered subscriptions", () => {
  test("priority orders handlers and once detaches after one call", async () => {
    const MessagePostedEvent = defineEvent<MessagePosted>();
    const order: string[] = [];
    MessagePostedEvent.on("low", () => order.push("low"));
    MessagePostedEvent.on("high", () => order.push("high"), {
      priority: 10,
    });
    MessagePostedEvent.on("one", () => order.push("once"), {
      priority: 5,
      once: true,
    });
    await MessagePostedEvent.emit({ roomId: "r", messageId: "m" });
    await MessagePostedEvent.emit({ roomId: "r", messageId: "m" });
    expect(order).toEqual(["high", "once", "low", "high", "low"]);
    expect(MessagePostedEvent.listenersOf()).toEqual(["low", "high"]);
  });

  test("emitMany, hasListeners and forget", async () => {
    const MessagePostedEvent = defineEvent<MessagePosted>();
    expect(MessagePostedEvent.hasListeners()).toBe(false);
    const seen: string[] = [];
    MessagePostedEvent.on("all", (data) => seen.push(data.messageId));
    await MessagePostedEvent.emitMany([
      { roomId: "r", messageId: "1" },
      { roomId: "r", messageId: "2" },
    ]);
    expect(seen).toEqual(["1", "2"]);
    expect(MessagePostedEvent.hasListeners()).toBe(true);
    MessagePostedEvent.forget();
    expect(MessagePostedEvent.hasListeners()).toBe(false);
  });
});
