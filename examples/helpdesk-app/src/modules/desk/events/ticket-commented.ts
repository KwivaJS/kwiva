import { defineEvent } from "@kwivajs/events";

export type TicketCommented = {
  id: string;
  ticketId: string;
  workspaceId: string;
  subject: string;
  userId: string;
  body: string;
  assigneeId: string | null;
  requesterId: string;
  createdAt: string;
  notify?: boolean;
};

// TicketCommentedEvent — emitted with the comment row and the ticket context
// needed by the activity, mail and broadcast listeners.
export const TicketCommentedEvent = defineEvent<TicketCommented>({
  name: "ticket.commented",
  broadcastOn: { private: "helpdesk.tickets" },
  broadcastAs: "ticket.commented",
  broadcastWith: (event) => ({
    id: event.id,
    ticketId: event.ticketId,
    workspaceId: event.workspaceId,
    body: event.body,
  }),
  listeners: ["record-activity", "send-ticket-mail", "broadcast-ticket-event"],
});
