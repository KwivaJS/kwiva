import { defineEvent } from "@kwivajs/events";

import type { TicketStatus } from "#/app/contracts";

export type TicketStatusChanged = {
  ticketId: string;
  workspaceId: string;
  subject: string;
  from: TicketStatus;
  to: TicketStatus;
  actorId: string;
  requesterId: string;
  assigneeId: string | null;
  changedAt: string;
  notify?: boolean;
};

// TicketStatusChangedEvent — status flips invalidate the cached summary and
// notify the requester; the broadcast listener keeps the live feed in sync.
export const TicketStatusChangedEvent = defineEvent<TicketStatusChanged>({
  name: "ticket.status-changed",
  broadcastOn: { private: "helpdesk.tickets" },
  broadcastAs: "ticket.status-changed",
  broadcastWith: (event) => ({
    ticketId: event.ticketId,
    workspaceId: event.workspaceId,
    from: event.from,
    to: event.to,
  }),
  listeners: [
    "record-activity",
    "send-ticket-mail",
    "broadcast-ticket-event",
    "invalidate-ticket-cache",
  ],
});
