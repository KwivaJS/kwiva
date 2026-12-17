// Notification delivery context — the injection seam between `notify` and the
// real (or faked) mail, database, broadcast, webhook and jobs backends.
//
// The framework leaves the context empty; app boot wires the real pieces
// (`setNotificationDeliveryContext({ mail: transport, database: handle,
// webhookSecret, jobs: dispatch })`) and tests supply fakes (or
// `fakeNotifications()`). Channels fall back to the ambient package state
// (@kwivajs/mail's transport, @kwivajs/data's installed handle) when a field is
// absent. Set replaces, reset clears.

import type { DatabaseHandle } from "@kwivajs/data";
import type { DispatchFn } from "@kwivajs/jobs";
import type { Transport } from "@kwivajs/mail";

import type {
  NotificationChannelName,
  NotificationDefinition,
  Notifiable,
} from "../notification/types";

/** One broadcast to a WS topic. */
export interface BroadcastMessage {
  readonly channel: string;
  readonly event?: string;
  readonly payload?: unknown;
}

/** Delivers a broadcast message (default: @kwivajs/http hub + named event). */
export type NotificationBroadcaster = (
  message: BroadcastMessage
) => void | Promise<void>;

/** A signed webhook request, as handed to a sender or the jobs queue. */
export interface WebhookRequest {
  readonly url: string;
  /** Serialized JSON body the signature covers. */
  readonly body: string;
  readonly headers: Record<string, string>;
}

/** What a webhook sender reports back. */
export interface WebhookResponse {
  readonly ok: boolean;
  readonly status: number;
}

/** Performs the webhook POST (default: global `fetch`). */
export type WebhookSender = (
  request: WebhookRequest
) => WebhookResponse | Promise<WebhookResponse>;

/** Metadata passed to a custom database writer. */
export interface NotificationDatabaseMeta {
  readonly notification: NotificationDefinition;
  readonly notifiable: Notifiable;
  readonly channel: "database";
}

/**
 * Persists a notification row. The default path inserts into the
 * `notifications` table through a `DatabaseHandle`; a custom writer owns
 * table choice and shaping.
 */
export type NotificationDatabaseWriter = (
  record: Record<string, unknown>,
  meta: NotificationDatabaseMeta
) => void | Promise<void>;

/** One channel delivery, as seen by a custom `deliver` override or a fake. */
export interface NotificationDeliveryRecord {
  readonly notification: NotificationDefinition;
  readonly notifiable: Notifiable;
  readonly channel: NotificationChannelName;
  readonly data: Record<string, unknown>;
}

/** Replaces channel delivery entirely (test fakes, custom fan-out). */
export type NotificationDeliveryHandler = (
  record: NotificationDeliveryRecord
) => void | Promise<void>;

/** Everything a notification delivery may need. Every field is optional. */
export interface NotificationDeliveryContext {
  /** Mail transport (default: @kwivajs/mail's configured transport). */
  readonly mail?: Transport;
  /**
   * Database handle, or a custom row writer (default: @kwivajs/data's
   * installed handle inserting into the `notifications` table).
   */
  readonly database?: DatabaseHandle | NotificationDatabaseWriter;
  /** Broadcast sink (default: @kwivajs/http hub + a registered named event). */
  readonly broadcast?: NotificationBroadcaster;
  /** Webhook sender (default: global `fetch`). */
  readonly webhook?: WebhookSender;
  /** HMAC-SHA256 secret used to sign webhook bodies. */
  readonly webhookSecret?: string;
  /** Jobs dispatcher: queues delivery and webhook retries when present. */
  readonly jobs?: DispatchFn;
  /** Intercepts every channel (fakes use this instead of the real ones). */
  readonly deliver?: NotificationDeliveryHandler;
}

let current: NotificationDeliveryContext = {};

/** Install a delivery context (replaces the previous one). */
export function setNotificationDeliveryContext(
  context: NotificationDeliveryContext
): void {
  current = context;
}

/** The active delivery context (empty object when nothing is wired). */
export function getNotificationDeliveryContext(): NotificationDeliveryContext {
  return current;
}

/** Clear the delivery context (test isolation / shutdown). */
export function resetNotificationDeliveryContext(): void {
  current = {};
}
