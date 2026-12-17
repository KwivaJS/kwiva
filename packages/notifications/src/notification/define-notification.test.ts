// defineNotification unit tests — definition shape and eager validation.

import { describe, expect, test } from "bun:test";

import { ValidationError } from "@kwivajs/core";

import { defineNotification } from "./define-notification";
import type { NotificationChannelName } from "./types";

describe("defineNotification", () => {
  test("builds a definition with channels, builders and flags", () => {
    const WelcomeNotification = defineNotification<{ name: string }>({
      channels: ["mail", "database"],
      mail: (data) => ({
        subject: `Hi ${data.name}`,
        render: (d) => `Hello ${d.name}`,
      }),
      database: (data, notifiable) => ({
        name: data.name,
        userId: notifiable.id,
      }),
      queue: true,
      afterCommit: true,
    });

    expect(WelcomeNotification.kind).toBe("notification");
    expect(WelcomeNotification.channels).toEqual(["mail", "database"]);
    expect(WelcomeNotification.queue).toBe(true);
    expect(WelcomeNotification.afterCommit).toBe(true);
    expect(WelcomeNotification.broadcast).toBeUndefined();
    expect(WelcomeNotification.webhook).toBeUndefined();
  });

  test("defaults queue and afterCommit to false", () => {
    const PlainNotification = defineNotification({
      channels: ["broadcast"],
      broadcast: () => ({ channel: "alerts" }),
    });
    expect(PlainNotification.queue).toBe(false);
    expect(PlainNotification.afterCommit).toBe(false);
  });

  test("rejects an empty channel list", () => {
    expect(() => defineNotification({ channels: [] })).toThrow(ValidationError);
  });

  test("rejects an unknown channel", () => {
    const channels = ["sms"] as unknown as NotificationChannelName[];
    expect(() => defineNotification({ channels })).toThrow(/Unknown/);
  });

  test("rejects duplicate channels", () => {
    expect(() =>
      defineNotification({
        channels: ["mail", "mail"],
        mail: () => ({ subject: "Hi", render: () => "" }),
      })
    ).toThrow(/Duplicate/);
  });

  test("rejects a declared channel without its builder", () => {
    expect(() => defineNotification({ channels: ["webhook"] })).toThrow(
      /"webhook" builder/
    );
  });
});
