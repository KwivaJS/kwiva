// Database channel — persist a notification row.
//
// Target resolution: an injected `database` (handle or custom writer) wins;
// otherwise @kwivajs/data's installed handle is used. With a handle the row is
// inserted into the conventional `notifications` table; a custom writer owns
// its own table/shape. No database anywhere is a typed, actionable error.

import { getDatabaseHandle } from "@kwivajs/data";
import type { DatabaseHandle } from "@kwivajs/data";

import type {
  NotificationDatabaseWriter,
  NotificationDeliveryContext,
} from "../delivery/context";
import { NotificationDeliveryError } from "../delivery/errors";
import { eraseNotification } from "../notification/define-notification";
import type { Notifiable, NotificationDefinition } from "../notification/types";

/** Default table for database notifications inserted through a handle. */
export const NOTIFICATIONS_TABLE = "notifications";

function isWriter(
  target: DatabaseHandle | NotificationDatabaseWriter
): target is NotificationDatabaseWriter {
  return typeof target === "function";
}

function missingDatabase(): NotificationDeliveryError {
  return new NotificationDeliveryError(
    "database",
    "missing-context",
    "No database available for the database notification channel — wire one with setNotificationDeliveryContext({ database }) or install @kwivajs/data's database handle"
  );
}

/** Deliver the database channel; returns the persisted row when it ran. */
export async function deliverDatabase<
  TData extends Record<string, unknown> = Record<string, unknown>,
>(
  notification: NotificationDefinition<TData>,
  notifiable: Notifiable,
  data: TData,
  context: NotificationDeliveryContext
): Promise<Record<string, unknown> | undefined> {
  const build = notification.database;
  if (build === undefined) return undefined;
  const record = build(data, notifiable);
  const target = context.database ?? getDatabaseHandle();
  if (target === undefined) throw missingDatabase();
  if (isWriter(target)) {
    await target(record, {
      notification: eraseNotification(notification),
      notifiable,
      channel: "database",
    });
    return record;
  }
  await target.kysely.insertInto(NOTIFICATIONS_TABLE).values(record).execute();
  return record;
}
