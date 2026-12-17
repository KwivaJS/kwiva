import { createLogger } from "@kwivajs/core";
import { defineListener } from "@kwivajs/events";

import {
  TicketCommentedEvent,
  type TicketCommented,
} from "#/modules/desk/events/ticket-commented";
import {
  TicketCreatedEvent,
  type TicketCreated,
} from "#/modules/desk/events/ticket-created";
import {
  acknowledgeTicketEscalation,
  startTicketEscalation,
} from "#/modules/desk/workflows/workflow-runtime";

const logger = createLogger({ level: "info" }).child({
  scope: "ticket-escalation-listener",
});

function shouldEscalate(priority: TicketCreated["priority"]): boolean {
  return priority === "urgent" || priority === "high";
}

/**
 * Start escalation only for high-priority tickets. The workflow uses an
 * idempotency key, so repeated emissions never create duplicate runs. When no
 * Postgres URL is configured the web process has no workflow client, and the
 * listener is a safe no-op.
 */
export const StartTicketEscalationListener = defineListener({
  on: TicketCreatedEvent,
  shouldHandle: (event) =>
    event.notify !== false && shouldEscalate(event.priority),
  handle: async (event: TicketCreated) => {
    try {
      await startTicketEscalation({
        workspaceId: event.workspaceId,
        ticketId: event.id,
        actorId: event.actorId,
      });
    } catch (error) {
      logger.warn("escalation start skipped", {
        ticketId: event.id,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  },
});

/** A comment by the assignee acknowledges an active escalation. */
export const AcknowledgeTicketEscalationListener = defineListener({
  on: TicketCommentedEvent,
  handle: async (event: TicketCommented) => {
    if (event.assigneeId === null || event.userId !== event.assigneeId) return;
    try {
      await acknowledgeTicketEscalation(event.ticketId, event.id, event.userId);
    } catch (error) {
      logger.warn("escalation acknowledgement skipped", {
        ticketId: event.ticketId,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  },
});
