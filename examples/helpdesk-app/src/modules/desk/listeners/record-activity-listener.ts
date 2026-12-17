import { createLogger, loadService } from "@kwivajs/core";
import { defineListener, type ListenerContext } from "@kwivajs/events";

import { ActivityService } from "#/modules/desk/services/activity-service";
import {
  AttachmentAddedEvent,
  type AttachmentAdded,
} from "#/modules/desk/events/attachment-added";
import {
  TicketAssignedEvent,
  type TicketAssigned,
} from "#/modules/desk/events/ticket-assigned";
import {
  TicketCommentedEvent,
  type TicketCommented,
} from "#/modules/desk/events/ticket-commented";
import {
  TicketCreatedEvent,
  type TicketCreated,
} from "#/modules/desk/events/ticket-created";
import {
  TicketPriorityChangedEvent,
  type TicketPriorityChanged,
} from "#/modules/desk/events/ticket-priority-changed";
import {
  TicketStatusChangedEvent,
  type TicketStatusChanged,
} from "#/modules/desk/events/ticket-status-changed";

const logger = createLogger({ level: "error" }).child({
  scope: "record-activity-listener",
});

interface ActivityInput {
  workspaceId: string;
  actorId: string;
  action: string;
  subjectType: string;
  subjectId: string;
  meta?: Record<string, unknown>;
}

/**
 * Activity is an audit side effect: a failure is logged and never fails the
 * originating mutation. The app context comes from the listener mount, so no
 * ad-hoc context bridge or raw SQL fallback is needed.
 */
async function record<T extends Record<string, unknown>>(
  context: ListenerContext<T>,
  input: ActivityInput
): Promise<void> {
  const app = context.ctx;
  if (app === undefined) {
    logger.warn("activity recording skipped: no app context", {
      action: input.action,
    });
    return;
  }
  try {
    await loadService(ActivityService, app).record(input);
  } catch (error) {
    logger.warn("activity recording skipped", {
      subjectId: input.subjectId,
      action: input.action,
      error: error instanceof Error ? error.message : String(error),
    });
  }
}

export const RecordTicketCreatedActivityListener = defineListener({
  on: TicketCreatedEvent,
  handle: (data: TicketCreated, context) =>
    record(context, {
      workspaceId: data.workspaceId,
      actorId: data.actorId,
      action: "ticket.created",
      subjectType: "ticket",
      subjectId: data.id,
      meta: { priority: data.priority },
    }),
});

export const RecordTicketCommentedActivityListener = defineListener({
  on: TicketCommentedEvent,
  handle: (data: TicketCommented, context) =>
    record(context, {
      workspaceId: data.workspaceId,
      actorId: data.userId,
      action: "ticket.commented",
      subjectType: "ticket",
      subjectId: data.ticketId,
      meta: { commentId: data.id },
    }),
});

export const RecordTicketStatusChangedActivityListener = defineListener({
  on: TicketStatusChangedEvent,
  handle: (data: TicketStatusChanged, context) =>
    record(context, {
      workspaceId: data.workspaceId,
      actorId: data.actorId,
      action: "ticket.status-changed",
      subjectType: "ticket",
      subjectId: data.ticketId,
      meta: { from: data.from, to: data.to },
    }),
});

export const RecordTicketAssignedActivityListener = defineListener({
  on: TicketAssignedEvent,
  handle: (data: TicketAssigned, context) =>
    record(context, {
      workspaceId: data.workspaceId,
      actorId: data.actorId,
      action: "ticket.assigned",
      subjectType: "ticket",
      subjectId: data.ticketId,
      meta: { from: data.previousAssigneeId, to: data.assigneeId },
    }),
});

export const RecordTicketPriorityChangedActivityListener = defineListener({
  on: TicketPriorityChangedEvent,
  handle: (data: TicketPriorityChanged, context) =>
    record(context, {
      workspaceId: data.workspaceId,
      actorId: data.actorId,
      action: "ticket.priority-changed",
      subjectType: "ticket",
      subjectId: data.ticketId,
      meta: { from: data.from, to: data.to },
    }),
});

export const RecordAttachmentAddedActivityListener = defineListener({
  on: AttachmentAddedEvent,
  handle: (data: AttachmentAdded, context) =>
    record(context, {
      workspaceId: data.workspaceId,
      actorId: data.actorId,
      action: "ticket.attachment-added",
      subjectType: "attachment",
      subjectId: data.id,
      meta: { ticketId: data.ticketId, mime: data.mime },
    }),
});
