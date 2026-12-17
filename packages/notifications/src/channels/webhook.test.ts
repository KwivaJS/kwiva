// Webhook channel tests — HMAC signing, direct send, jobs dispatch, errors.

import { afterEach, describe, expect, test } from "bun:test";
import { createHmac } from "node:crypto";

import type { DispatchFn } from "@kwivajs/jobs";

import {
  resetNotificationDeliveryContext,
  setNotificationDeliveryContext,
} from "../delivery/context";
import type { WebhookRequest } from "../delivery/context";
import { NotificationDeliveryError } from "../delivery/errors";
import { notify } from "../delivery/notify";
import { defineNotification } from "../notification/define-notification";

import { signWebhook, WEBHOOK_SIGNATURE_HEADER } from "./webhook";

afterEach(() => {
  resetNotificationDeliveryContext();
});

const HookNotification = defineNotification<{ id: string }>({
  channels: ["webhook"],
  webhook: (data, notifiable) => ({
    url: "https://example.test/hook",
    payload: { id: data.id, user: notifiable.id },
    headers: { "x-custom": "1", [WEBHOOK_SIGNATURE_HEADER]: "spoofed" },
  }),
});

describe("webhook notification channel", () => {
  test("signs the body with HMAC-SHA256", async () => {
    const body = '{"id":"p1"}';
    const signature = await signWebhook(body, "shh");
    const expected = `sha256=${createHmac("sha256", "shh").update(body).digest("hex")}`;
    expect(signature).toBe(expected);
    expect(await signWebhook(body, "other")).not.toBe(signature);
  });

  test("posts a signed request through the injected sender", async () => {
    const requests: WebhookRequest[] = [];
    setNotificationDeliveryContext({
      webhookSecret: "shh",
      webhook: (request) => {
        requests.push(request);
        return { ok: true, status: 204 };
      },
    });
    await notify({ id: "u1" }, HookNotification, { id: "p1" });
    const request = requests[0];
    expect(request?.url).toBe("https://example.test/hook");
    expect(request?.headers["x-custom"]).toBe("1");
    expect(JSON.parse(request?.body ?? "null")).toEqual({
      id: "p1",
      user: "u1",
    });
    if (request === undefined) throw new Error("expected a request");
    expect(request.headers[WEBHOOK_SIGNATURE_HEADER]).toBe(
      await signWebhook(request.body, "shh")
    );
  });

  test("dispatches through jobs when a dispatcher is wired", async () => {
    const dispatched: unknown[] = [];
    const jobs: DispatchFn = async (_job, input) => {
      dispatched.push(input as unknown);
      return "job-1";
    };
    setNotificationDeliveryContext({
      webhookSecret: "shh",
      jobs,
      webhook: () => {
        throw new Error("must not send directly");
      },
    });
    await notify({ id: "u1" }, HookNotification, { id: "p1" });
    expect(dispatched).toHaveLength(1);
    expect((dispatched[0] as WebhookRequest).url).toBe(
      "https://example.test/hook"
    );
  });

  test("requires a signing secret", async () => {
    setNotificationDeliveryContext({
      webhook: () => ({ ok: true, status: 200 }),
    });
    const failure = await notify({ id: "u1" }, HookNotification, {
      id: "p1",
    }).catch((error: unknown) => error);
    expect(failure).toBeInstanceOf(NotificationDeliveryError);
    expect((failure as NotificationDeliveryError).reason).toBe(
      "missing-context"
    );
  });

  test("wraps non-ok responses as delivery failures", async () => {
    setNotificationDeliveryContext({
      webhookSecret: "shh",
      webhook: () => ({ ok: false, status: 503 }),
    });
    const failure = await notify({ id: "u1" }, HookNotification, {
      id: "p1",
    }).catch((error: unknown) => error);
    expect(failure).toBeInstanceOf(NotificationDeliveryError);
    const typed = failure as NotificationDeliveryError;
    expect(typed.reason).toBe("delivery-failed");
    expect(typed.message).toContain("503");
  });
});
