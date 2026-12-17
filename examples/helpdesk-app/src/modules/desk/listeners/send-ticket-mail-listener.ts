import { loadService } from "@kwivajs/core";
import {
  defineListener,
  type ListenerContext,
  type ListenerQueue,
} from "@kwivajs/events";
import { notify } from "@kwivajs/notifications";

import type { TicketView } from "#/app/contracts";
import { TicketAssignedNotification } from "#/app/notifications/ticket-assigned-notification";
import { NotificationService } from "#/modules/desk/services/notification-service";
import { ProfileService } from "#/modules/workspace/services/profile-service";
import { TicketAssignedEvent } from "#/modules/desk/events/ticket-assigned";
import { TicketCommentedEvent } from "#/modules/desk/events/ticket-commented";
import { TicketCreatedEvent } from "#/modules/desk/events/ticket-created";
import { TicketStatusChangedEvent } from "#/modules/desk/events/ticket-status-changed";

/** Team inbox used as the watcher copy of ticket notifications. */
export const DESK_WATCHERS = "watchers@helpdesk.local";

const QUEUE: ListenerQueue = { tries: 3, backoff: "exponential" };

async function emailOf<T extends Record<string, unknown>>(
  context: ListenerContext<T>,
  userId: string | null
): Promise<string> {
  if (userId === null) return DESK_WATCHERS;
  const profile = await loadService(ProfileService, context.ctx).byId(userId);
  return profile?.email ?? `${userId}@helpdesk.local`;
}

function view(seed: {
  id: string;
  workspaceId: string;
  subject: string;
  requesterId: string;
  assigneeId?: string | null;
  status?: TicketView["status"];
  priority?: TicketView["priority"];
  body?: string;
  createdAt: string;
  updatedAt?: string;
}): TicketView {
  return {
    body: seed.body ?? "",
    status: seed.status ?? "open",
    priority: seed.priority ?? "normal",
    assigneeId: seed.assigneeId ?? null,
    updatedAt: seed.updatedAt ?? seed.createdAt,
    ...seed,
  } as TicketView;
}

export const SendTicketCreatedMailListener = defineListener({
  on: TicketCreatedEvent,
  shouldHandle: (event) => event.notify !== false,
  queue: QUEUE,
  handle: async (event, context) => {
    await loadService(NotificationService, context.ctx).ticketCreated(
      view({
        id: event.id,
        workspaceId: event.workspaceId,
        subject: event.subject,
        body: event.body,
        priority: event.priority,
        requesterId: event.requesterId,
        assigneeId: event.assigneeId,
        createdAt: event.createdAt,
      }),
      [DESK_WATCHERS]
    );
  },
});

export const SendTicketCommentedMailListener = defineListener({
  on: TicketCommentedEvent,
  shouldHandle: (event) => event.notify !== false,
  queue: QUEUE,
  handle: async (event, context) => {
    const recipient = await emailOf(
      context,
      event.assigneeId ?? event.requesterId
    );
    await loadService(NotificationService, context.ctx).ticketAssigned(
      view({
        id: event.ticketId,
        workspaceId: event.workspaceId,
        subject: event.subject,
        requesterId: event.requesterId,
        assigneeId: event.assigneeId,
        createdAt: event.createdAt,
        body: event.body,
      }),
      recipient
    );
  },
});

export const SendTicketStatusChangedMailListener = defineListener({
  on: TicketStatusChangedEvent,
  shouldHandle: (event) => event.notify !== false,
  queue: QUEUE,
  handle: async (event, context) => {
    const recipient = await emailOf(
      context,
      event.assigneeId ?? event.requesterId
    );
    await loadService(NotificationService, context.ctx).ticketAssigned(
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
  },
});

export const SendTicketAssignedMailListener = defineListener({
  on: TicketAssignedEvent,
  queue: QUEUE,
  handle: async (event, context) => {
    if (event.assigneeId === null) return;
    const recipient = await emailOf(context, event.assigneeId);
    // Multi-channel: mail plus the database inbox in one declaration.
    await notify(
      { id: event.assigneeId, email: recipient },
      TicketAssignedNotification,
      {
        ticketId: event.ticketId,
        workspaceId: event.workspaceId,
        subject: event.subject,
        assignedBy: event.actorId,
      }
    );
  },
});
