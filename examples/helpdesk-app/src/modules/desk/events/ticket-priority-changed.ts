import { defineEvent } from "@kwivajs/events";

import type { TicketPriority } from "#/app/contracts";

// TicketPriorityChangedEvent — priority is triage state, separate from a
// status change; listeners record it and refresh the live feed.
export type TicketPriorityChanged = {
  ticketId: string;
  workspaceId: string;
  subject: string;
  from: TicketPriority;
  to: TicketPriority;
  actorId: string;
  changedAt: string;
};

export const TicketPriorityChangedEvent = defineEvent<TicketPriorityChanged>({
  name: "ticket.priority-changed",
  broadcastOn: { private: "helpdesk.tickets" },
  broadcastAs: "ticket.priority-changed",
  broadcastWith: (event) => ({
    ticketId: event.ticketId,
    workspaceId: event.workspaceId,
    from: event.from,
    to: event.to,
  }),
  listeners: ["record-activity", "broadcast-ticket-event"],
});
