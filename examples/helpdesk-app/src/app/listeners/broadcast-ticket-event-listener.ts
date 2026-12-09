import { defineListener } from "@kwiva/events";
import { broadcastEvent } from "@kwiva/http";

import { AttachmentAddedEvent } from "../events/attachment-added";
import { TicketCommentedEvent } from "../events/ticket-commented";
import { TicketCreatedEvent } from "../events/ticket-created";
import { TicketStatusChangedEvent } from "../events/ticket-status-changed";

// The events package stays transport-agnostic: @kwiva/http owns the only
// events → WebSocket edge. `broadcastOn` declares the private topic on the
// event; the per-workspace override is the concrete channel clients join.
const channelFor = (workspaceId: string): string =>
  `helpdesk.tickets.${workspaceId}`;

export const BroadcastTicketCreatedListener = defineListener({
  on: TicketCreatedEvent,
  handle: async (event) => {
    await broadcastEvent(TicketCreatedEvent, event, {
      channels: channelFor(event.workspaceId),
    });
  },
});

export const BroadcastTicketCommentedListener = defineListener({
  on: TicketCommentedEvent,
  handle: async (event) => {
    await broadcastEvent(TicketCommentedEvent, event, {
      channels: channelFor(event.workspaceId),
    });
  },
});

export const BroadcastTicketStatusChangedListener = defineListener({
  on: TicketStatusChangedEvent,
  handle: async (event) => {
    await broadcastEvent(TicketStatusChangedEvent, event, {
      channels: channelFor(event.workspaceId),
    });
  },
});

export const BroadcastAttachmentAddedListener = defineListener({
  on: AttachmentAddedEvent,
  handle: async (event) => {
    await broadcastEvent(AttachmentAddedEvent, event, {
      channels: channelFor(event.workspaceId),
    });
  },
});
