import { defineEvent } from "@kwivajs/events";

// TicketAssignedEvent — assignment changes carry the previous and next
// assignee so listeners can record a precise audit entry.
export type TicketAssigned = {
  ticketId: string;
  workspaceId: string;
  subject: string;
  assigneeId: string | null;
  previousAssigneeId: string | null;
  requesterId: string;
  actorId: string;
  assignedAt: string;
};

export const TicketAssignedEvent = defineEvent<TicketAssigned>({
  name: "ticket.assigned",
  broadcastOn: { private: "helpdesk.tickets" },
  broadcastAs: "ticket.assigned",
  broadcastWith: (event) => ({
    ticketId: event.ticketId,
    workspaceId: event.workspaceId,
    assigneeId: event.assigneeId,
  }),
  listeners: [
    "record-activity",
    "send-ticket-mail",
    "broadcast-ticket-event",
    "invalidate-ticket-cache",
  ],
});
