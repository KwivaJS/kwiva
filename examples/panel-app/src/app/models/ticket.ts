import { defineModel } from "@kwivajs/data";

/** Minimal domain row: the Panel resource and auto-REST routes both use it. */
export const Ticket = defineModel((f) => ({
  id: f.id(),
  title: f.string(),
  status: f.enum("open", "pending", "resolved").default("open"),
  createdAt: f.dateTime(),
}));
