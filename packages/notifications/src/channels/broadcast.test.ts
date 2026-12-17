// Broadcast channel tests — injected sink, http hub default, named event.

import { afterEach, describe, expect, test } from "bun:test";

import { defineEvent, disposeEventBus, installEventBus } from "@kwivajs/events";
import { resetHub, subscribe } from "@kwivajs/http";

import {
  resetNotificationDeliveryContext,
  setNotificationDeliveryContext,
} from "../delivery/context";
import type { BroadcastMessage } from "../delivery/context";
import { notify } from "../delivery/notify";
import { defineNotification } from "../notification/define-notification";

afterEach(() => {
  resetHub();
  disposeEventBus();
  resetNotificationDeliveryContext();
});

const PostedNotification = defineNotification<{ id: string }>({
  channels: ["broadcast"],
  broadcast: (data) => ({
    channel: `posts.${data.id}`,
    event: "PostCreated",
    payload: { id: data.id },
  }),
});

describe("broadcast notification channel", () => {
  test("hands the message to an injected broadcaster", async () => {
    const messages: BroadcastMessage[] = [];
    setNotificationDeliveryContext({
      broadcast: (message) => {
        messages.push(message);
      },
    });
    await notify({}, PostedNotification, { id: "p1" });
    expect(messages).toEqual([
      { channel: "posts.p1", event: "PostCreated", payload: { id: "p1" } },
    ]);
  });

  test("defaults to the http hub with an event/data envelope", async () => {
    const received: unknown[] = [];
    subscribe("posts.p1", (message) => received.push(message));
    await notify({}, PostedNotification, { id: "p1" });
    expect(received).toEqual([{ event: "PostCreated", data: { id: "p1" } }]);
  });

  test("also emits a registered event by catalog name", async () => {
    const bus = installEventBus();
    const PostCreatedEvent = defineEvent<{ id: string }>({
      name: "PostCreated",
    });
    bus.register(PostCreatedEvent);
    const seen: string[] = [];
    PostCreatedEvent.on("test", (data) => {
      seen.push(data.id);
    });
    await notify({}, PostedNotification, { id: "p1" });
    expect(seen).toEqual(["p1"]);
  });

  test("skips the event emit when the name is not registered", async () => {
    const received: unknown[] = [];
    subscribe("posts.p1", (message) => received.push(message));
    await notify({}, PostedNotification, { id: "p1" });
    expect(received).toHaveLength(1);
  });
});
