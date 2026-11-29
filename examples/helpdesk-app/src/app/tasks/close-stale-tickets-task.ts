import { getDb } from "@kwiva/data";
import { defineTask } from "@kwiva/jobs";

const DAY_MS = 86_400_000;
const STALE_DAYS = 14;

async function closeStale(now: Date): Promise<number> {
  const cutoff = new Date(now.getTime() - STALE_DAYS * DAY_MS).toISOString();
  const results = await getDb()
    .updateTable("tickets")
    .set({ status: "closed", updated_at: now.toISOString() })
    .where("status", "in", ["open", "pending"])
    .where("updated_at", "<", cutoff)
    .execute();
  return results.reduce(
    (total, result) => total + Number(result.numUpdatedRows),
    0
  );
}

// CloseStaleTicketsTask — daily cron (04:00), overlap-safe. The task owns its
// database read/write through the @kwiva/data facade; engines are never
// imported into app code.
export const CloseStaleTicketsTask = defineTask({
  schedule: "0 4 * * *",
  description: "Close tickets with no activity for fourteen days",
  preventOverlapping: true,
  handler: async (ctx) => {
    try {
      const count = await closeStale(ctx.now);
      ctx.logger.info("closed stale tickets", { count });
      return count;
    } catch (error) {
      ctx.logger.warn("stale ticket sweep skipped", {
        error: error instanceof Error ? error.message : String(error),
      });
      return 0;
    }
  },
});
