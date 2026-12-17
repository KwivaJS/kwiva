import { defineListener } from "@kwivajs/events";
import { broadcastEvent } from "@kwivajs/http";

import { AttachmentAddedEvent } from "#/modules/desk/events/attachment-added";
import { TicketAssignedEvent } from "#/modules/desk/events/ticket-assigned";
import { TicketCommentedEvent } from "#/modules/desk/events/ticket-commented";
import { TicketCreatedEvent } from "#/modules/desk/events/ticket-created";
import { TicketPriorityChangedEvent } from "#/modules/desk/events/ticket-priority-changed";
import { TicketStatusChangedEvent } from "#/modules/desk/events/ticket-status-changed";

// The events package stays transport-agnostic: @kwivajs/http owns the only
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

export const BroadcastTicketAssignedListener = defineListener({
  on: TicketAssignedEvent,
  handle: async (event) => {
    await broadcastEvent(TicketAssignedEvent, event, {
      channels: channelFor(event.workspaceId),
    });
  },
});

export const BroadcastTicketPriorityChangedListener = defineListener({
  on: TicketPriorityChangedEvent,
  handle: async (event) => {
    await broadcastEvent(TicketPriorityChangedEvent, event, {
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
