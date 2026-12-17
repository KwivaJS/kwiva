import { defineModel } from "@kwivajs/data";

/**
 * Conventional `notifications` table written by
 * `@kwivajs/notifications`' database channel. Panel keeps its own
 * `panel_notifications`; this one is the app-facing inbox.
 */
export const Notification = defineModel(
  (f) => ({
    id: f.id(),
    userId: f.string(),
    type: f.string(),
    payload: f.json().optional(),
    readAt: f.dateTime().optional(),
  }),
  { timestamps: true, routes: false }
);
