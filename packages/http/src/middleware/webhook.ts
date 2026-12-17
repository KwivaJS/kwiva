// Webhooks (W4-04, ADR-0145).
//
// Outbound: `webhook(url, payload, { secret, event, id? })` POSTs JSON signed
// with HMAC-SHA256 over `<timestamp>.<body>` (`sha256=<hex>`), carrying the
// timestamp, event and id headers. A `dispatcher` option is the retry seam:
// @kwivajs/http takes a function instead of depending on @kwivajs/jobs.
//
// Inbound: `verifyWebhook(ctx, { secret, tolerance })` needs the raw-body
// capture (the wire bytes are what was signed), checks the timestamp window
// and compares the signature in constant time.

import { KwivaError } from "@kwivajs/core";

import type { HttpContext } from "../pipeline/context";
import { rawBodyText } from "./raw-body";
import { constantTimeEqual, hmacSha256Hex } from "./signature";

/** Header carrying `sha256=<hex>`. */
export const WEBHOOK_SIGNATURE_HEADER = "x-kwiva-signature";
/** Header carrying the unix-seconds signing timestamp. */
export const WEBHOOK_TIMESTAMP_HEADER = "x-kwiva-timestamp";
/** Header carrying the event name. */
export const WEBHOOK_EVENT_HEADER = "x-kwiva-event";
/** Header carrying the delivery id. */
export const WEBHOOK_ID_HEADER = "x-kwiva-id";

/** One signed outbound request (the unit a retry dispatcher sees). */
export interface WebhookRequest {
  url: string;
  method: "POST";
  headers: Record<string, string>;
  body: string;
}

/** Delivery result (compatible with a jobs-backed dispatcher). */
export interface WebhookResponse {
  ok: boolean;
  status: number;
}

/** Dispatcher seam: defaults to `fetch`, swap for retries/queues. */
export type WebhookDispatcher = (
  request: WebhookRequest
) => WebhookResponse | Promise<WebhookResponse>;

export interface WebhookOptions {
  /** Signing secret (apps pass an env-ref-resolved value). */
  secret: string;
  /** Event name sent in the header and covered by the signature. */
  event: string;
  /** Delivery id (default: a random UUID). */
  id?: string;
  /** Unix-seconds timestamp override (tests / replay). */
  timestamp?: number;
  /** Retry/queue seam; defaults to a direct `fetch`. */
  dispatcher?: WebhookDispatcher;
  /** Extra headers merged before the signing headers. */
  headers?: Record<string, string>;
}

export interface VerifyWebhookOptions {
  /** Signing secret. */
  secret: string;
  /** Accepted clock skew in seconds (default 300). */
  tolerance?: number;
  /** Clock override in milliseconds (tests). */
  now?: () => number;
  /** Signature header name (default `x-kwiva-signature`). */
  signatureHeader?: string;
  /** Timestamp header name (default `x-kwiva-timestamp`). */
  timestampHeader?: string;
}

function payloadOf(timestamp: number, body: string): string {
  return `${timestamp}.${body}`;
}

async function defaultDispatcher(
  request: WebhookRequest
): Promise<WebhookResponse> {
  const response = await fetch(request.url, {
    method: request.method,
    headers: request.headers,
    body: request.body,
  });
  return { ok: response.ok, status: response.status };
}

/** Sign and deliver one webhook (or hand it to the dispatcher seam). */
export async function webhook(
  url: string,
  payload: unknown,
  options: WebhookOptions
): Promise<WebhookResponse> {
  const body = JSON.stringify(payload ?? null);
  const timestamp = options.timestamp ?? Math.floor(Date.now() / 1000);
  const id = options.id ?? crypto.randomUUID();
  const signature = await hmacSha256Hex(
    options.secret,
    payloadOf(timestamp, body)
  );
  const request: WebhookRequest = {
    url,
    method: "POST",
    headers: {
      "content-type": "application/json",
      ...options.headers,
      [WEBHOOK_TIMESTAMP_HEADER]: String(timestamp),
      [WEBHOOK_EVENT_HEADER]: options.event,
      [WEBHOOK_ID_HEADER]: id,
      [WEBHOOK_SIGNATURE_HEADER]: `sha256=${signature}`,
    },
    body,
  };
  return (options.dispatcher ?? defaultDispatcher)(request);
}

function headerValue(
  headers: Headers | Record<string, string | undefined>,
  name: string
): string | undefined {
  if (headers instanceof Headers) return headers.get(name) ?? undefined;
  return headers[name.toLowerCase()];
}

/**
 * Verify a webhook from its raw bytes + headers. Returns false for a missing
 * or malformed signature, a timestamp outside the tolerance window, or a
 * signature mismatch (constant-time compare).
 */
export async function verifyWebhookBytes(
  body: string | Uint8Array,
  headers: Headers | Record<string, string | undefined>,
  options: VerifyWebhookOptions
): Promise<boolean> {
  const signature = headerValue(
    headers,
    options.signatureHeader ?? WEBHOOK_SIGNATURE_HEADER
  );
  const rawTimestamp = headerValue(
    headers,
    options.timestampHeader ?? WEBHOOK_TIMESTAMP_HEADER
  );
  if (signature === undefined || rawTimestamp === undefined) return false;
  const timestamp = Number(rawTimestamp);
  if (!Number.isFinite(timestamp)) return false;
  const nowSeconds = Math.floor((options.now?.() ?? Date.now()) / 1000);
  if (Math.abs(nowSeconds - timestamp) > (options.tolerance ?? 300)) {
    return false;
  }
  const text = typeof body === "string" ? body : new TextDecoder().decode(body);
  const expected = `sha256=${await hmacSha256Hex(
    options.secret,
    payloadOf(timestamp, text)
  )}`;
  return constantTimeEqual(expected, signature);
}

/**
 * Verify a webhook request in the pipeline. Requires the route to opt into
 * `rawBody()`: verification over a re-serialized JSON body would not match
 * the wire bytes the sender signed.
 */
export async function verifyWebhook(
  ctx: HttpContext,
  options: VerifyWebhookOptions
): Promise<boolean> {
  const body = rawBodyText(ctx);
  if (body === undefined) {
    throw new KwivaError(
      "BAD_REQUEST",
      "verifyWebhook requires the rawBody() middleware on this route"
    );
  }
  return verifyWebhookBytes(body, ctx.headers, options);
}
