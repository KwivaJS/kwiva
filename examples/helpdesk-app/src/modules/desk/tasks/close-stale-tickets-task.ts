import { runWithTenant } from "@kwivajs/core";
import { getDb } from "@kwivajs/data";
import { defineTask } from "@kwivajs/jobs";

import { invalidateTickets } from "#/modules/desk/services/scope";

const DAY_MS = 86_400_000;
const STALE_DAYS = 14;

async function workspaceIds(): Promise<string[]> {
  const rows = await getDb()
    .selectFrom("tickets")
    .select("workspace_id")
    .distinct()
    .where("deleted_at", "is", null)
    .execute();
  return rows
    .map((row) => row["workspace_id"])
    .filter((id): id is string => typeof id === "string" && id !== "");
}

async function closeStale(now: Date): Promise<number> {
  const cutoff = new Date(now.getTime() - STALE_DAYS * DAY_MS).toISOString();
  let closed = 0;
  for (const workspaceId of await workspaceIds()) {
    closed += await runWithTenant({ tenantId: workspaceId }, async () => {
      const results = await getDb()
        .updateTable("tickets")
        .set({ status: "closed", updated_at: now.toISOString() })
        .where("workspace_id", "=", workspaceId)
        .where("deleted_at", "is", null)
        .where("status", "in", ["open", "pending"])
        .where("updated_at", "<", cutoff)
        .execute();
      const count = results.reduce(
        (total, result) => total + Number(result.numUpdatedRows),
        0
      );
      if (count > 0) await invalidateTickets(workspaceId);
      return count;
    });
  }
  return closed;
}

// CloseStaleTicketsTask — daily cron (04:00), overlap-safe. Runs per
// workspace so tenant-scoped cache invalidation stays correct, and never
// touches soft-deleted rows.
export const CloseStaleTicketsTask = defineTask({
  schedule: "0 4 * * *",
  description: "Close tickets with no activity for fourteen days",
  preventOverlapping: true,
  handler: async (ctx) => {
    const count = await closeStale(ctx.now);
    ctx.logger.info("closed stale tickets", { count });
    return count;
  },
});
