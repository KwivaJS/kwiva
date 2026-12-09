import { getCache } from "@kwiva/core";
import { defineListener } from "@kwiva/events";

import { TicketCreatedEvent } from "../events/ticket-created";
import { TicketStatusChangedEvent } from "../events/ticket-status-changed";

// Summary counts are cached under `tickets.<workspaceId>` and tagged with the
// workspace tag. Both mutating events purge the tag so the next read recomputes.
async function invalidate(workspaceId: string): Promise<void> {
  await getCache().invalidateTags([
    `tickets:${workspaceId}`,
    `summary:${workspaceId}`,
  ]);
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
