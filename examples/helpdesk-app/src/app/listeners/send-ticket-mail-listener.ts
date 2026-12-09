import { defineListener, type ListenerQueue } from "@kwiva/events";

import type { TicketView } from "../contracts";
import { TicketAssignedMail } from "../mail/ticket-assigned-mail";
import { TicketCreatedMail } from "../mail/ticket-created-mail";
import { ticketServices } from "../events/context";
import { TicketCommentedEvent } from "../events/ticket-commented";
import { TicketCreatedEvent } from "../events/ticket-created";
import { TicketStatusChangedEvent } from "../events/ticket-status-changed";

/** Team inbox used when no recipient list is supplied by the emitter. */
export const DESK_WATCHERS = "watchers@helpdesk.local";

const QUEUE: ListenerQueue = { tries: 3, backoff: "exponential" };

type TicketSeed = Pick<
  TicketView,
  "id" | "workspaceId" | "subject" | "requesterId" | "createdAt"
> &
  Partial<TicketView>;

function view(seed: TicketSeed): TicketView {
  return {
    body: "",
    status: "open",
    priority: "normal",
    assigneeId: null,
    updatedAt: seed.createdAt,
    ...seed,
  };
}

function inbox(userId: string): string {
  return `${userId}@helpdesk.local`;
}

// SendTicketMailListener — one listener per mail-worthy event. The created
// event goes through NotificationService when the app context is bound; the
// other two use the standalone mailables so listeners never import models.
export const SendTicketCreatedMailListener = defineListener({
  on: TicketCreatedEvent,
  shouldHandle: (event) => event.notify !== false,
  queue: QUEUE,
  handle: async (event) => {
    const ticket = view({
      id: event.id,
      workspaceId: event.workspaceId,
      subject: event.subject,
      body: event.body,
      status: "open",
      priority: event.priority,
      requesterId: event.requesterId,
      assigneeId: event.assigneeId,
      createdAt: event.createdAt,
      updatedAt: event.createdAt,
    });
    const services = ticketServices();
    if (services !== undefined) {
      await services.NotificationService.ticketCreated(ticket, [DESK_WATCHERS]);
      return;
    }
    await TicketCreatedMail.send(DESK_WATCHERS, {
      id: event.id,
      subject: event.subject,
      body: event.body,
      requesterEmail: inbox(event.requesterId),
      url: `https://helpdesk.local/tickets/${event.id}`,
    });
  },
});

export const SendTicketCommentedMailListener = defineListener({
  on: TicketCommentedEvent,
  shouldHandle: (event) => event.notify !== false,
  queue: QUEUE,
  handle: async (event) => {
    await TicketAssignedMail.send(inbox(event.assigneeId ?? event.userId), {
      id: event.ticketId,
      subject: event.subject,
      assigneeEmail: inbox(event.assigneeId ?? event.userId),
      status: "open",
      note: event.body,
      url: `https://helpdesk.local/tickets/${event.ticketId}`,
    });
  },
});

export const SendTicketStatusChangedMailListener = defineListener({
  on: TicketStatusChangedEvent,
  shouldHandle: (event) => event.notify !== false,
  queue: QUEUE,
  handle: async (event) => {
    const recipient = inbox(event.assigneeId ?? event.requesterId);
    const services = ticketServices();
    if (services !== undefined) {
      await services.NotificationService.ticketAssigned(
        view({
          id: event.ticketId,
          workspaceId: event.workspaceId,
          subject: event.subject,
          requesterId: event.requesterId,
          assigneeId: event.assigneeId,
          status: event.to,
          createdAt: event.changedAt,
        }),
        recipient
      );
      return;
    }
    await TicketAssignedMail.send(recipient, {
      id: event.ticketId,
      subject: event.subject,
      assigneeEmail: recipient,
      status: event.to,
      note: `Status moved from ${event.from} to ${event.to}`,
      url: `https://helpdesk.local/tickets/${event.ticketId}`,
    });
  },
});
