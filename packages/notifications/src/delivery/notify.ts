// notify — resolve a notification's channels and deliver each one.
//
// Delivery order is the notification's channel order; the first failure
// propagates and stops the rest (the caller or the queued job retries the
// whole notification). `queue` dispatches through the injected jobs seam when
// one is wired, else defers in-process with core's after-response scope;
// `afterCommit` holds delivery until the ambient transaction commits.

import {
  afterResponse,
  currentTransactionId,
  onTransactionCommit,
} from "@kwivajs/core";
import { defineJob } from "@kwivajs/jobs";

import { deliverBroadcast } from "../channels/broadcast";
import { deliverDatabase } from "../channels/database";
import { deliverMail } from "../channels/mail";
import { deliverWebhook } from "../channels/webhook";
import { eraseNotification } from "../notification/define-notification";
import type {
  Notifiable,
  NotificationChannelName,
  NotificationDefinition,
} from "../notification/types";

import { getNotificationDeliveryContext } from "./context";

/** Input carried by the queued notification-delivery job. */
export interface NotificationDeliveryJobInput {
  readonly notifiable: Notifiable;
  readonly notification: NotificationDefinition;
  readonly data: Record<string, unknown>;
}

/** Deliver one channel through the active context. */
async function deliverChannel(
  channel: NotificationChannelName,
  notifiable: Notifiable,
  notification: NotificationDefinition,
  data: Record<string, unknown>
): Promise<void> {
  const context = getNotificationDeliveryContext();
  switch (channel) {
    case "mail":
      await deliverMail(notification, notifiable, data, context);
      return;
    case "database":
      await deliverDatabase(notification, notifiable, data, context);
      return;
    case "broadcast":
      await deliverBroadcast(notification, notifiable, data, context);
      return;
    case "webhook":
      await deliverWebhook(notification, notifiable, data, context);
      return;
  }
}

/** Run every declared channel, in order (or the custom `deliver` override). */
async function deliverNow(
  notifiable: Notifiable,
  notification: NotificationDefinition,
  data: Record<string, unknown>
): Promise<void> {
  const context = getNotificationDeliveryContext();
  for (const channel of notification.channels) {
    if (context.deliver !== undefined) {
      await context.deliver({ notification, notifiable, channel, data });
      continue;
    }
    await deliverChannel(channel, notifiable, notification, data);
  }
}

/** Queued delivery: one job carries the notification, notifiable and data. */
const NotificationDeliveryJob = defineJob<NotificationDeliveryJobInput>({
  name: "notification.deliver",
  queue: "notifications",
  tries: 3,
  handler: async (input) =>
    deliverNow(input.notifiable, input.notification, input.data),
});

/** Honor `queue` (jobs seam or after-response) around actual delivery. */
async function runDelivery(
  notifiable: Notifiable,
  notification: NotificationDefinition,
  data: Record<string, unknown>
): Promise<void> {
  if (!notification.queue) {
    await deliverNow(notifiable, notification, data);
    return;
  }
  const context = getNotificationDeliveryContext();
  if (context.jobs !== undefined) {
    await context.jobs(NotificationDeliveryJob, {
      notifiable,
      notification,
      data,
    });
    return;
  }
  afterResponse(() => deliverNow(notifiable, notification, data));
}

/**
 * Deliver `notification` to `notifiable` with `data`.
 *
 * Every declared channel runs in order. With `afterCommit` inside a
 * transaction, delivery is registered on the commit hook instead; with
 * `queue` it goes through the jobs dispatcher (or the after-response scope).
 */
export async function notify<
  TData extends Record<string, unknown> = Record<string, unknown>,
>(
  notifiable: Notifiable,
  notification: NotificationDefinition<TData>,
  data: TData
): Promise<void> {
  // Erased for orchestration only: the same `data` object reaches the
  // original typed builders, so the widening cast is sound.
  const erased = eraseNotification(notification);
  if (erased.afterCommit && currentTransactionId() !== undefined) {
    onTransactionCommit(() => runDelivery(notifiable, erased, data));
    return;
  }
  await runDelivery(notifiable, erased, data);
}
