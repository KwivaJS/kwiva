// Webhook channel — signed POST with optional jobs-backed retries.
//
// The JSON body is signed with HMAC-SHA256 (`crypto.subtle`) and sent as
// `x-kwiva-signature: sha256=<hex>`; the secret comes from the delivery
// context. When a jobs dispatcher is wired the POST is dispatched as a job
// (retried by the worker), otherwise it runs directly through the sender.

import { defineJob } from "@kwivajs/jobs";

import type {
  NotificationDeliveryContext,
  WebhookRequest,
  WebhookResponse,
  WebhookSender,
} from "../delivery/context";
import { getNotificationDeliveryContext } from "../delivery/context";
import { NotificationDeliveryError } from "../delivery/errors";
import type { Notifiable, NotificationDefinition } from "../notification/types";

/** Header carrying the HMAC-SHA256 signature. */
export const WEBHOOK_SIGNATURE_HEADER = "x-kwiva-signature";

function toHex(buffer: ArrayBuffer): string {
  return [...new Uint8Array(buffer)]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

/** Sign a webhook body: `sha256=<hex HMAC-SHA256>` keyed by `secret`. */
export async function signWebhook(
  body: string,
  secret: string
): Promise<string> {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const signature = await crypto.subtle.sign("HMAC", key, encoder.encode(body));
  return `sha256=${toHex(signature)}`;
}

/** POST through `fetch` and report the response. */
async function fetchWebhook(request: WebhookRequest): Promise<WebhookResponse> {
  const response = await fetch(request.url, {
    method: "POST",
    headers: request.headers,
    body: request.body,
  });
  return { ok: response.ok, status: response.status };
}

/** Send one signed request with the context's sender (or `fetch`). */
export async function sendWebhook(
  request: WebhookRequest
): Promise<WebhookResponse> {
  const context = getNotificationDeliveryContext();
  const sender: WebhookSender = context.webhook ?? fetchWebhook;
  const response = await sender(request);
  if (!response.ok) {
    throw new NotificationDeliveryError(
      "webhook",
      "delivery-failed",
      `Webhook POST ${request.url} failed with status ${String(response.status)}`
    );
  }
  return response;
}

/** The queued webhook POST (retried by the worker). */
export const DeliverWebhookJob = defineJob<WebhookRequest>({
  name: "notification.webhook",
  queue: "notifications",
  tries: 3,
  backoff: "exponential",
  handler: async (request) => sendWebhook(request),
});

function missingSecret(): NotificationDeliveryError {
  return new NotificationDeliveryError(
    "webhook",
    "missing-context",
    "Webhook notifications need a signing secret — set it with setNotificationDeliveryContext({ webhookSecret })"
  );
}

/** Build, sign and send/dispatch the webhook channel. */
export async function deliverWebhook<
  TData extends Record<string, unknown> = Record<string, unknown>,
>(
  notification: NotificationDefinition<TData>,
  notifiable: Notifiable,
  data: TData,
  context: NotificationDeliveryContext
): Promise<WebhookRequest | undefined> {
  const build = notification.webhook;
  if (build === undefined) return undefined;
  const content = build(data, notifiable);
  const secret = context.webhookSecret;
  if (secret === undefined || secret === "") throw missingSecret();
  const body = JSON.stringify(content.payload ?? {});
  const request: WebhookRequest = {
    url: content.url,
    body,
    headers: {
      "content-type": "application/json",
      ...content.headers,
      [WEBHOOK_SIGNATURE_HEADER]: await signWebhook(body, secret),
    },
  };
  if (context.jobs !== undefined) {
    await context.jobs(DeliverWebhookJob, request);
  } else {
    await sendWebhook(request);
  }
  return request;
}
