import { createLogger } from "@kwiva/core";
import { getDb } from "@kwiva/data";
import { defineListener, type ListenerQueue } from "@kwiva/events";

import {
  AttachmentAddedEvent,
  type AttachmentAdded,
} from "../events/attachment-added";
import { ticketServices } from "../events/context";
import {
  TicketCommentedEvent,
  type TicketCommented,
} from "../events/ticket-commented";
import {
  TicketCreatedEvent,
  type TicketCreated,
} from "../events/ticket-created";
import {
  TicketStatusChangedEvent,
  type TicketStatusChanged,
} from "../events/ticket-status-changed";

// The listener factories do not receive an AppContext. When the composition
// root binds one we use ActivityService; otherwise the audit row is written
// through the @kwiva/data facade — no model import, no engine import.
const logger = createLogger({ level: "error" }).child({
  scope: "record-activity-listener",
});
const QUEUE: ListenerQueue = { tries: 3, backoff: "exponential" };

type ActivityInput = {
  workspaceId: string;
  actorId: string;
  action: string;
  subjectType: string;
  subjectId: string;
  meta?: Record<string, unknown>;
};

async function writeActivity(input: ActivityInput): Promise<void> {
  const services = ticketServices();
  if (services !== undefined) {
    await services.ActivityService.record(input);
    return;
  }
  const now = new Date().toISOString();
  await getDb()
    .insertInto("activities")
    .values({
      id: crypto.randomUUID(),
      workspace_id: input.workspaceId,
      actor_id: input.actorId,
      action: input.action,
      subject_type: input.subjectType,
      subject_id: input.subjectId,
      meta: JSON.stringify(input.meta ?? {}),
      created_at: now,
      updated_at: now,
    })
    .execute();
}

async function record(input: ActivityInput, id: string): Promise<void> {
  try {
    await writeActivity(input);
  } catch (error) {
    // Activity is an audit side effect: never fail the originating mutation.
    logger.warn("activity recording skipped", {
      subjectId: id,
      action: input.action,
      error: error instanceof Error ? error.message : String(error),
    });
  }
}

function metaOf(event: object): Record<string, unknown> {
  return { source: "listener", payload: event };
}

function onCreated(data: TicketCreated): Promise<void> {
  return record(
    {
      workspaceId: data.workspaceId,
      actorId: data.actorId,
      action: "ticket.created",
      subjectType: "ticket",
      subjectId: data.id,
      meta: metaOf({ id: data.id, priority: data.priority }),
    },
    data.id
  );
}

function onCommented(data: TicketCommented): Promise<void> {
  return record(
    {
      workspaceId: data.workspaceId,
      actorId: data.userId,
      action: "ticket.commented",
      subjectType: "comment",
      subjectId: data.id,
      meta: metaOf({ ticketId: data.ticketId }),
    },
    data.id
  );
}

function onStatusChanged(data: TicketStatusChanged): Promise<void> {
  return record(
    {
      workspaceId: data.workspaceId,
      actorId: data.actorId,
      action: "ticket.status-changed",
      subjectType: "ticket",
      subjectId: data.ticketId,
      meta: metaOf({ from: data.from, to: data.to }),
    },
    data.ticketId
  );
}

function onAttachment(data: AttachmentAdded): Promise<void> {
  return record(
    {
      workspaceId: data.workspaceId,
      actorId: data.actorId,
      action: "ticket.attachment-added",
      subjectType: "attachment",
      subjectId: data.id,
      meta: metaOf({ ticketId: data.ticketId, mime: data.mime }),
    },
    data.id
  );
}

// One listener per event keeps each `defineListener` binding explicit; all four
// auto-subscribe on module import, like Laravel's listener discovery.
export const RecordTicketCreatedActivityListener = defineListener({
  on: TicketCreatedEvent,
  queue: QUEUE,
  handle: onCreated,
});

export const RecordTicketCommentedActivityListener = defineListener({
  on: TicketCommentedEvent,
  queue: QUEUE,
  handle: onCommented,
});

export const RecordTicketStatusChangedActivityListener = defineListener({
  on: TicketStatusChangedEvent,
  queue: QUEUE,
  handle: onStatusChanged,
});

export const RecordAttachmentAddedActivityListener = defineListener({
  on: AttachmentAddedEvent,
  queue: QUEUE,
  handle: onAttachment,
});
