import { createLogger } from "@kwiva/core";
import type { BusEnvelope } from "@kwiva/events";

import { AttachmentAddedEvent } from "./attachment-added";
import { createEventBus } from "@kwiva/events";
import { TicketCommentedEvent } from "./ticket-commented";
import { TicketCreatedEvent } from "./ticket-created";
import { TicketStatusChangedEvent } from "./ticket-status-changed";

// TicketEventBus — the app's explicit event catalog and interception seam.
// Listeners stay subscribed through their own events; the bus adds a name →
// event registry plus one logging middleware in front of every emission.
const logger = createLogger({ level: "info" }).child({
  scope: "ticket-event-bus",
});

export const TicketEventBus = createEventBus({
  middleware: [
    (envelope: BusEnvelope, next): Promise<void> => {
      logger.info("ticket event", {
        event: envelope.name,
        driver: envelope.driver,
        workspaceId: (envelope.payload as { workspaceId?: unknown })
          .workspaceId,
      });
      return next(envelope);
    },
  ],
});

TicketEventBus.register(TicketCreatedEvent, "ticket.created");
TicketEventBus.register(TicketCommentedEvent, "ticket.commented");
TicketEventBus.register(TicketStatusChangedEvent, "ticket.status-changed");
TicketEventBus.register(AttachmentAddedEvent, "ticket.attachment-added");
