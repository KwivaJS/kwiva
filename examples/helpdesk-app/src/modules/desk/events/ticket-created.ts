import { defineEvent } from "@kwivajs/events";

import type { TicketPriority } from "#/app/contracts";

// Payloads are type aliases: `defineEvent` requires `Record<string, unknown>`
// and aliases carry the implicit index signature that interfaces do not.
export type TicketCreated = {
  id: string;
  workspaceId: string;
  subject: string;
  body: string;
  priority: TicketPriority;
  requesterId: string;
  assigneeId: string | null;
  actorId: string;
  createdAt: string;
  /** Opt-out for notification listeners (demos and hermetic tests). */
  notify?: boolean;
};

// TicketCreatedEvent — emitted after a ticket is persisted. `broadcastOn`
// declares the private feed topic; listeners narrow it to the workspace
// channel with a per-payload override at delivery time.
export const TicketCreatedEvent = defineEvent<TicketCreated>({
  name: "ticket.created",
  broadcastOn: { private: "helpdesk.tickets" },
  broadcastAs: "ticket.created",
  broadcastWith: (event) => ({
    id: event.id,
    workspaceId: event.workspaceId,
    subject: event.subject,
    priority: event.priority,
  }),
  listeners: [
    "record-activity",
    "send-ticket-mail",
    "broadcast-ticket-event",
    "invalidate-ticket-cache",
  ],
});
