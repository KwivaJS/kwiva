// @kwivajs/notifications — testing domain: the notification fake.
export {
  assertNothingSent,
  assertSent,
  assertSentOn,
  fakeNotifications,
  restoreNotifications,
} from "./fake";
export type {
  NotificationPredicate,
  NotificationsFake,
  RecordedNotification,
} from "./fake";
