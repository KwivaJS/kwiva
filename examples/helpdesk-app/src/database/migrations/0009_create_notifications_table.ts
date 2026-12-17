import { defineMigration } from "@kwivajs/data";

import { Notification } from "../../app/models/notification";

/**
 * The app-facing `notifications` inbox written by the
 * `@kwivajs/notifications` database channel. Panel's own tables live in
 * `0008_create_panel_tables`.
 */
export const createNotificationsTable = defineMigration(
  "0009_create_notifications_table",
  (db) => {
    db.createTableForModel(Notification);
  },
  (db) => {
    db.dropTableForModel(Notification);
  }
);
