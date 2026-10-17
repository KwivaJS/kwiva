// Event testing fakes — record emissions instead of delivering.

import { describe, expect, test } from "bun:test";

import { defineEvent } from "../event/define-event";
import {
  assertEmitted,
  assertNotEmitted,
  assertNothingEmitted,
  emittedEvents,
  fakeEvents,
  restoreEvents,
} from "./fake";

type MessagePosted = {
  roomId: string;
  messageId: string;
};

describe("fakeEvents", () => {
  test("records emissions and skips listeners", async () => {
    const MessagePostedEvent = defineEvent<MessagePosted>({});
    let calls = 0;
    MessagePostedEvent.on("counter", () => {
      calls += 1;
    });
    fakeEvents(MessagePostedEvent);
    try {
      await MessagePostedEvent.emit({ roomId: "r", messageId: "m" });
      expect(calls).toBe(0);
      expect(emittedEvents()).toEqual([
        { event: MessagePostedEvent, data: { roomId: "r", messageId: "m" } },
      ]);
    } finally {
      restoreEvents();
    }
  });

  test("assertEmitted/assertNotEmitted match by identity", async () => {
    const AEvent = defineEvent<MessagePosted>({});
    const BEvent = defineEvent<MessagePosted>({});
    fakeEvents(AEvent, BEvent);
    try {
      await AEvent.emit({ roomId: "r", messageId: "m" });
      assertEmitted(AEvent);
      assertEmitted(AEvent, (data) => data.roomId === "r");
      expect(() =>
        assertEmitted(AEvent, (data) => data.roomId === "other")
      ).toThrow();
      expect(() => assertEmitted(BEvent)).toThrow();
      assertNotEmitted(BEvent);
      expect(() => assertNotEmitted(AEvent)).toThrow();
    } finally {
      restoreEvents();
    }
  });

  test("assertNothingEmitted passes only when clean", async () => {
    const MessagePostedEvent = defineEvent<MessagePosted>({});
    fakeEvents(MessagePostedEvent);
    try {
      assertNothingEmitted();
      await MessagePostedEvent.emitIf(false, { roomId: "r", messageId: "m" });
      assertNothingEmitted();
      await MessagePostedEvent.emit({ roomId: "r", messageId: "m" });
      expect(() => assertNothingEmitted()).toThrow();
    } finally {
      restoreEvents();
    }
  });

  test("restoreEvents resumes delivery and clears records", async () => {
    const MessagePostedEvent = defineEvent<MessagePosted>({});
    let calls = 0;
    MessagePostedEvent.on("counter", () => {
      calls += 1;
    });
    fakeEvents(MessagePostedEvent);
    await MessagePostedEvent.emit({ roomId: "r", messageId: "m" });
    restoreEvents();
    expect(emittedEvents()).toEqual([]);
    await MessagePostedEvent.emit({ roomId: "r", messageId: "m" });
    expect(calls).toBe(1);
  });
});
