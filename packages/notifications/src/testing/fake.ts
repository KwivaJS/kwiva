// Notification testing fakes (Laravel's `Notification::fake()` +
// `assertSentTo` family).
//
// `fakeNotifications()` swaps the delivery context for a recorder: `notify`
// still runs channel selection, queue and after-commit logic, but every
// channel is recorded instead of delivered. Assertions match the notification
// object identity (the const reference) and an optional predicate over the
// recorded delivery. Always `restoreNotifications()` in `afterEach`.
//
// Standalone assertions require an active fake; the returned object exposes
// the same methods plus the recorded deliveries.

import {
  getNotificationDeliveryContext,
  setNotificationDeliveryContext,
} from "../delivery/context";
import type {
  NotificationDeliveryContext,
  NotificationDeliveryRecord,
} from "../delivery/context";
import type {
  NotificationChannelName,
  NotificationDefinition,
} from "../notification/types";

/** One recorded channel delivery. */
export type RecordedNotification = NotificationDeliveryRecord;

/** Optional filter over a recorded delivery (notifiable, data, channel…). */
export type NotificationPredicate = (record: RecordedNotification) => boolean;

/** The notification fake surface. */
export interface NotificationsFake {
  /** Recorded deliveries, oldest first. */
  readonly sent: readonly RecordedNotification[];
  /** Assert `notification` was delivered (optionally matching `predicate`). */
  assertSent<TData extends Record<string, unknown>>(
    notification: NotificationDefinition<TData>,
    predicate?: NotificationPredicate
  ): void;
  /** Assert some notification was delivered on `channel`. */
  assertSentOn(
    channel: NotificationChannelName,
    predicate?: NotificationPredicate
  ): void;
  /** Assert nothing was delivered at all. */
  assertNothingSent(): void;
  /** Restore the previous delivery context and clear the record. */
  restore(): void;
}

interface ActiveFake {
  readonly fake: NotificationsFake;
  readonly previous: NotificationDeliveryContext;
  readonly records: RecordedNotification[];
}

let active: ActiveFake | undefined;

function requireActive(): ActiveFake {
  if (active === undefined) {
    throw new Error(
      "no active notifications fake; call fakeNotifications() first"
    );
  }
  return active;
}

/**
 * Throw unless `notification` was delivered with a record matching
 * `predicate` (default: any delivery).
 */
export function assertSent<TData extends Record<string, unknown>>(
  notification: NotificationDefinition<TData>,
  predicate: NotificationPredicate = () => true
): void {
  const { records } = requireActive();
  const matched = records.some(
    (record) =>
      Object.is(record.notification, notification) && predicate(record)
  );
  if (!matched) {
    throw new Error("expected notification to have been sent, but it was not");
  }
}

/** Throw unless something was delivered on `channel` matching `predicate`. */
export function assertSentOn(
  channel: NotificationChannelName,
  predicate: NotificationPredicate = () => true
): void {
  const { records } = requireActive();
  const matched = records.some(
    (record) => record.channel === channel && predicate(record)
  );
  if (!matched) {
    throw new Error(
      `expected a notification on channel "${channel}", but none was sent`
    );
  }
}

/** Throw if any notification was delivered. */
export function assertNothingSent(): void {
  const { records } = requireActive();
  if (records.length > 0) {
    throw new Error(
      `expected no notifications to have been sent, but ${String(records.length)} were`
    );
  }
}

/** Restore the delivery context captured before faking (idempotent). */
export function restoreNotifications(): void {
  const current = active;
  if (current === undefined) return;
  active = undefined;
  setNotificationDeliveryContext(current.previous);
}

/** Replace channel delivery with a recorder. Restore with `restoreNotifications`. */
export function fakeNotifications(): NotificationsFake {
  if (active !== undefined) return active.fake;
  const previous = getNotificationDeliveryContext();
  const records: RecordedNotification[] = [];
  setNotificationDeliveryContext({
    deliver: (record) => {
      records.push(record);
    },
  });
  const fake: NotificationsFake = {
    get sent(): readonly RecordedNotification[] {
      return [...records];
    },
    assertSent: (notification, predicate) =>
      assertSent(notification, predicate),
    assertSentOn: (channel, predicate) => assertSentOn(channel, predicate),
    assertNothingSent: () => assertNothingSent(),
    restore: () => restoreNotifications(),
  };
  active = { fake, previous, records };
  return fake;
}
