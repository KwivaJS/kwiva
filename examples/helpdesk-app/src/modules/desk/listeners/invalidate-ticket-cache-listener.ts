import { getCache } from "@kwivajs/core";
import { defineListener } from "@kwivajs/events";

import { TicketCreatedEvent } from "#/modules/desk/events/ticket-created";
import { TicketPriorityChangedEvent } from "#/modules/desk/events/ticket-priority-changed";
import { TicketStatusChangedEvent } from "#/modules/desk/events/ticket-status-changed";

// Summary counts are cached under `tickets.summary.<workspaceId>` and tagged
// with the workspace tag. Mutating events purge the tag so the next read
// recomputes. Assignment does not affect the summary counts, so it is not
// listed here.
async function invalidate(workspaceId: string): Promise<void> {
  await getCache().invalidateTags([`tickets:${workspaceId}`]);
}

export const InvalidateTicketCreatedCacheListener = defineListener({
  on: TicketCreatedEvent,
  handle: async (event) => {
    await invalidate(event.workspaceId);
  },
});

export const InvalidateTicketStatusChangedCacheListener = defineListener({
  on: TicketStatusChangedEvent,
  handle: async (event) => {
    await invalidate(event.workspaceId);
  },
});

export const InvalidateTicketPriorityChangedCacheListener = defineListener({
  on: TicketPriorityChangedEvent,
  handle: async (event) => {
    await invalidate(event.workspaceId);
  },
});
