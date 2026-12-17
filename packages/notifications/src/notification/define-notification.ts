// defineNotification — multi-channel notification factory
// (docs/plans/framework-parity-adaptation.md#W1-05).
//
// The `const` declaration IS the notification identity: `defineNotification`
// takes no string name argument, and by convention the const name ends with
// `Notification`. A notification declares its channels and one builder per
// channel; `notify(notifiable, Notification, data)` (see `../delivery`)
// resolves those builders at delivery time.
//
// Validation is eager: an unknown/duplicate channel or a declared channel
// without its builder fails here, not at send time.

import { ValidationError } from "@kwivajs/core";

import type {
  DefineNotificationOptions,
  NotificationChannelName,
  NotificationDefinition,
} from "./types";

/** Every built-in channel, in canonical order. */
export const NOTIFICATION_CHANNELS: readonly NotificationChannelName[] = [
  "mail",
  "database",
  "broadcast",
  "webhook",
];

/** Normalize and validate the channel list (non-empty, known, unique). */
function normalizeChannels(
  channels: readonly NotificationChannelName[]
): NotificationChannelName[] {
  if (channels.length === 0) {
    throw new ValidationError(
      "defineNotification requires at least one channel"
    );
  }
  const seen = new Set<NotificationChannelName>();
  const normalized: NotificationChannelName[] = [];
  for (const channel of channels) {
    if (!NOTIFICATION_CHANNELS.includes(channel)) {
      throw new ValidationError(
        `Unknown notification channel "${String(channel)}" — expected one of ${NOTIFICATION_CHANNELS.join(", ")}`
      );
    }
    if (seen.has(channel)) {
      throw new ValidationError(`Duplicate notification channel "${channel}"`);
    }
    seen.add(channel);
    normalized.push(channel);
  }
  return normalized;
}

/** Every declared channel must have the matching content builder. */
function assertBuilders<TData extends Record<string, unknown>>(
  options: DefineNotificationOptions<TData>,
  channels: readonly NotificationChannelName[]
): void {
  for (const channel of channels) {
    if (options[channel] === undefined) {
      throw new ValidationError(
        `Notification channel "${channel}" requires a "${channel}" builder`
      );
    }
  }
}

/**
 * Erase the data type at an orchestration boundary (queue payloads, delivery
 * metadata). The same `data` object still reaches the original builders, so
 * the cast is sound; it only widens what the boundary can inspect.
 */
export function eraseNotification<TData extends Record<string, unknown>>(
  notification: NotificationDefinition<TData>
): NotificationDefinition {
  return notification as unknown as NotificationDefinition;
}

/** Declare a multi-channel notification. The const name ends with `Notification`. */
export function defineNotification<
  TData extends Record<string, unknown> = Record<string, unknown>,
>(options: DefineNotificationOptions<TData>): NotificationDefinition<TData> {
  const channels = normalizeChannels(options.channels);
  assertBuilders(options, channels);
  return Object.freeze({
    kind: "notification" as const,
    channels: Object.freeze(channels),
    queue: options.queue ?? false,
    afterCommit: options.afterCommit ?? false,
    mail: options.mail,
    database: options.database,
    broadcast: options.broadcast,
    webhook: options.webhook,
  });
}
