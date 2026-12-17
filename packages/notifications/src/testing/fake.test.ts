// Notification fake tests — recording, assertions, restore, guard rails.

import { afterEach, describe, expect, test } from "bun:test";

import { runWithAfterResponse } from "@kwivajs/core";

import {
  resetNotificationDeliveryContext,
  setNotificationDeliveryContext,
} from "../delivery/context";
import { notify } from "../delivery/notify";
import { defineNotification } from "../notification/define-notification";

import {
  assertNothingSent,
  assertSent,
  assertSentOn,
  fakeNotifications,
  restoreNotifications,
} from "./fake";

afterEach(() => {
  restoreNotifications();
  resetNotificationDeliveryContext();
});

const WelcomeNotification = defineNotification<{ name: string }>({
  channels: ["mail", "database"],
  mail: (data) => ({ subject: "Hi", render: () => data.name }),
  database: (data, notifiable) => ({
    name: data.name,
    userId: notifiable.id,
  }),
});

describe("notification fakes", () => {
  test("records every channel and supports the assertions", async () => {
    const fake = fakeNotifications();
    assertNothingSent();
    await notify({ id: "u1", email: "ada@example.com" }, WelcomeNotification, {
      name: "Ada",
    });
    assertSent(WelcomeNotification);
    assertSentOn("mail");
    assertSentOn(
      "database",
      (record) => record.notifiable.id === "u1" && record.data.name === "Ada"
    );
    expect(fake.sent.map((record) => record.channel)).toEqual([
      "mail",
      "database",
    ]);
  });

  test("predicates narrow assertions and mismatches throw", async () => {
    fakeNotifications();
    await notify({ id: "u1" }, WelcomeNotification, { name: "Ada" });
    assertSent(WelcomeNotification, (record) => record.data.name === "Ada");
    expect(() =>
      assertSent(WelcomeNotification, (record) => record.data.name === "Grace")
    ).toThrow(/sent/);
    expect(() => assertSentOn("webhook")).toThrow(/webhook/);
  });

  test("records queued notifications after the after-response flush", async () => {
    fakeNotifications();
    const QueuedNotification = defineNotification({
      channels: ["database"],
      database: () => ({ id: "row-1" }),
      queue: true,
    });
    await runWithAfterResponse(async () => {
      await notify({ id: "u1" }, QueuedNotification, {});
      assertNothingSent();
    });
    assertSentOn("database");
  });

  test("restore brings the previous delivery context back", async () => {
    const channels: string[] = [];
    setNotificationDeliveryContext({
      broadcast: (message) => {
        channels.push(message.channel);
      },
    });
    const AlertsNotification = defineNotification({
      channels: ["broadcast"],
      broadcast: () => ({ channel: "alerts" }),
    });
    fakeNotifications();
    await notify({}, AlertsNotification, {});
    expect(channels).toHaveLength(0);
    restoreNotifications();
    await notify({}, AlertsNotification, {});
    expect(channels).toEqual(["alerts"]);
  });

  test("assertions require an active fake", () => {
    expect(() => assertSent(WelcomeNotification)).toThrow(/fakeNotifications/);
    expect(() => assertNothingSent()).toThrow(/fakeNotifications/);
  });
});
