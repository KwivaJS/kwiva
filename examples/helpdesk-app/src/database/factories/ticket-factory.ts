import { defineFactory } from "@kwivajs/data";

import { Ticket } from "#/modules/desk/models/ticket";

/** Deterministic tickets across the demo status/priority matrix. */
export const TicketFactory = defineFactory(Ticket, (f) => ({
  workspaceId: f.uuid(),
  subject: f.sequence((n) => `Ticket ${n}`),
  body: f.lorem(1),
  status: f.pick(["open", "pending", "resolved", "closed"] as const),
  priority: f.pick(["low", "normal", "high", "urgent"] as const),
  requesterId: f.uuid(),
  assigneeId: f.uuid(),
}));
