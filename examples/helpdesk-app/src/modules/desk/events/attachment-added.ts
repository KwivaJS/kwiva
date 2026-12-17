import { defineEvent } from "@kwivajs/events";

export type AttachmentAdded = {
  id: string;
  ticketId: string;
  workspaceId: string;
  key: string;
  name: string;
  mime: string;
  size: number;
  actorId: string;
  createdAt: string;
};

// AttachmentAddedEvent — file metadata (never file bytes) travels on the
// event; listeners record activity and push a feed update.
export const AttachmentAddedEvent = defineEvent<AttachmentAdded>({
  name: "ticket.attachment-added",
  broadcastOn: { private: "helpdesk.tickets" },
  broadcastAs: "ticket.attachment-added",
  broadcastWith: (event) => ({
    id: event.id,
    ticketId: event.ticketId,
    workspaceId: event.workspaceId,
    name: event.name,
  }),
  listeners: ["record-activity", "broadcast-ticket-event"],
});
