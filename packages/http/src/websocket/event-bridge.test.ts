// Event broadcasting bridge — domain events onto WS channels.

import { describe, expect, test } from "bun:test";

import { defineEvent } from "@kwivajs/events";

import { broadcastEvent, emitAndBroadcast } from "./event-bridge";
import { resetHub, subscribe } from "./hub.js";

type MessagePosted = {
  roomId: string;
  messageId: string;
};

function collect(topic: string): { messages: unknown[]; off: () => void } {
  const messages: unknown[] = [];
  const off = subscribe(topic, (message) => {
    messages.push(message);
  });
  return { messages, off };
}

describe("broadcastEvent", () => {
  test("broadcasts the payload to broadcastOn channels", async () => {
    resetHub();
    const MessagePostedEvent = defineEvent<MessagePosted>({
      broadcastOn: "chat.room-1",
    });
    const feed = collect("chat.room-1");
    try {
      const channels = await broadcastEvent(MessagePostedEvent, {
        roomId: "room-1",
        messageId: "m",
      });
      expect(channels).toEqual(["chat.room-1"]);
      expect(feed.messages).toEqual([{ roomId: "room-1", messageId: "m" }]);
    } finally {
      feed.off();
    }
  });

  test("falls back to channelFor when broadcastOn is absent", async () => {
    resetHub();
    const MessagePostedEvent = defineEvent<MessagePosted>({
      broadcast: (e) => `chat.${e.roomId}`,
    });
    const feed = collect("chat.room-7");
    try {
      const channels = await broadcastEvent(MessagePostedEvent, {
        roomId: "room-7",
        messageId: "m",
      });
      expect(channels).toEqual(["chat.room-7"]);
      expect(feed.messages).toHaveLength(1);
    } finally {
      feed.off();
    }
  });

  test("broadcastAs wraps, broadcastWith subsets, broadcastWhen gates", async () => {
    resetHub();
    const MessagePostedEvent = defineEvent<MessagePosted>({
      broadcastOn: [{ private: "chat.room-1" }, "chat.global"],
      broadcastAs: "MessagePosted",
      broadcastWith: (e) => ({ messageId: e.messageId }),
      broadcastWhen: (e) => e.roomId !== "muted",
    });
    const priv = collect("chat.room-1");
    const pub = collect("chat.global");
    try {
      const gated = await broadcastEvent(MessagePostedEvent, {
        roomId: "muted",
        messageId: "m",
      });
      expect(gated).toEqual([]);
      expect(priv.messages).toHaveLength(0);
      const channels = await broadcastEvent(MessagePostedEvent, {
        roomId: "room-1",
        messageId: "m",
      });
      expect(channels).toEqual(["chat.room-1", "chat.global"]);
      expect(priv.messages).toEqual([
        { event: "MessagePosted", data: { messageId: "m" } },
      ]);
      expect(pub.messages).toEqual([
        { event: "MessagePosted", data: { messageId: "m" } },
      ]);
    } finally {
      priv.off();
      pub.off();
    }
  });

  test("emitAndBroadcast emits to listeners and broadcasts", async () => {
    resetHub();
    const MessagePostedEvent = defineEvent<MessagePosted>({
      broadcastOn: "chat.room-1",
    });
    const received: MessagePosted[] = [];
    const offListener = MessagePostedEvent.on("recorder", (data) => {
      received.push(data);
    });
    const feed = collect("chat.room-1");
    try {
      const channels = await emitAndBroadcast(MessagePostedEvent, {
        roomId: "room-1",
        messageId: "m",
      });
      expect(received).toHaveLength(1);
      expect(feed.messages).toHaveLength(1);
      expect(channels).toEqual(["chat.room-1"]);
    } finally {
      offListener();
      feed.off();
    }
  });
});
