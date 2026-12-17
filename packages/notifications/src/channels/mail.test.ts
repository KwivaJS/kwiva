// Mail channel tests — memory transport, recipient resolution, failures.

import { afterEach, describe, expect, test } from "bun:test";

import { KwivaError, ValidationError } from "@kwivajs/core";
import { MemoryTransport } from "@kwivajs/mail";

import {
  resetNotificationDeliveryContext,
  setNotificationDeliveryContext,
} from "../delivery/context";
import { notify } from "../delivery/notify";
import { defineNotification } from "../notification/define-notification";

afterEach(() => {
  resetNotificationDeliveryContext();
});

describe("mail notification channel", () => {
  test("sends through the injected transport via defineMail", async () => {
    const memory = new MemoryTransport();
    setNotificationDeliveryContext({ mail: memory });
    const WelcomeNotification = defineNotification<{ name: string }>({
      channels: ["mail"],
      mail: (data) => ({
        subject: `Welcome ${data.name}`,
        render: (d) => `Hello ${d.name}`,
      }),
    });
    await notify({ id: "u1", email: "ada@example.com" }, WelcomeNotification, {
      name: "Ada",
    });
    expect(memory.sent).toHaveLength(1);
    expect(memory.sent[0]).toMatchObject({
      to: ["ada@example.com"],
      subject: "Welcome Ada",
      body: "Hello Ada",
    });
  });

  test("content `to` overrides the notifiable email and html travels", async () => {
    const memory = new MemoryTransport();
    setNotificationDeliveryContext({ mail: memory });
    const TeamNotification = defineNotification({
      channels: ["mail"],
      mail: () => ({
        to: "team@example.com",
        subject: "Team update",
        render: () => "text body",
        html: "<p>html body</p>",
      }),
    });
    await notify({ email: "ignored@example.com" }, TeamNotification, {});
    expect(memory.sent[0]).toMatchObject({
      to: ["team@example.com"],
      body: "text body",
      html: "<p>html body</p>",
    });
  });

  test("requires a recipient", async () => {
    const memory = new MemoryTransport();
    setNotificationDeliveryContext({ mail: memory });
    const NoRecipientNotification = defineNotification({
      channels: ["mail"],
      mail: () => ({ subject: "Hi", render: () => "body" }),
    });
    await expect(
      notify({ id: "u1" }, NoRecipientNotification, {})
    ).rejects.toBeInstanceOf(ValidationError);
    expect(memory.sent).toHaveLength(0);
  });

  test("propagates transport failures as typed errors", async () => {
    setNotificationDeliveryContext({
      mail: {
        name: "failing",
        send: () => {
          throw new Error("smtp down");
        },
      },
    });
    const WelcomeNotification = defineNotification({
      channels: ["mail"],
      mail: () => ({ subject: "Hi", render: () => "body" }),
    });
    const failure = await notify(
      { email: "ada@example.com" },
      WelcomeNotification,
      {}
    ).catch((error: unknown) => error);
    expect(failure).toBeInstanceOf(KwivaError);
  });
});
