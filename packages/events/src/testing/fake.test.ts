// Event testing fakes — record emissions instead of delivering.

import { describe, expect, test } from "bun:test";

import { disposeEventBus, installEventBus } from "../bus/install";
import { defineEvent } from "../event/define-event";
import { emit } from "../helpers/helpers";
import {
  assertEmitted,
  assertEmittedTimes,
  assertListening,
  assertNotEmitted,
  assertNothingEmitted,
  emittedEvents,
  fakeEvents,
  fakeFor,
  resetEvents,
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

describe("extended fakes", () => {
  test("assertEmittedTimes counts matching emissions", async () => {
    const Created = defineEvent<{ id: string }>();
    fakeEvents(Created);
    try {
      await Created.emit({ id: "1" });
      await Created.emit({ id: "2" });
      assertEmittedTimes(Created, 2);
      assertEmittedTimes(Created, 1, (data) => data.id === "1");
      expect(() => assertEmittedTimes(Created, 3)).toThrow();
    } finally {
      restoreEvents();
    }
  });

  test("assertListening checks subscribed listener names", () => {
    const Created = defineEvent<{ id: string }>();
    Created.on("audit", () => {});
    assertListening(Created, "audit");
    expect(() => assertListening(Created, "missing")).toThrow();
  });

  test("fakeFor scopes faking and restores in finally", async () => {
    const Created = defineEvent<{ id: string }>();
    let calls = 0;
    Created.on("counter", () => {
      calls += 1;
    });
    installEventBus();
    try {
      await fakeFor(async () => {
        await emit(Created, { id: "1" });
        expect(calls).toBe(0);
        assertEmitted(Created);
      }, Created);
      expect(calls).toBe(0);
      await emit(Created, { id: "2" });
      expect(calls).toBe(1);
    } finally {
      restoreEvents();
      disposeEventBus();
    }
  });

  test("resetEvents clears the record while staying faked", async () => {
    const Created = defineEvent<{ id: string }>();
    fakeEvents(Created);
    try {
      await Created.emit({ id: "1" });
      resetEvents();
      assertNothingEmitted();
      await Created.emit({ id: "2" });
      assertEmitted(Created, (data) => data.id === "2");
    } finally {
      restoreEvents();
    }
  });
});
