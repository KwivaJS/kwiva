import { getDb } from "@kwiva/data";
import { defineTask } from "@kwiva/jobs";
import { getStorage } from "@kwiva/storage";

const BATCH = 100;

async function purgeSoftDeleted(): Promise<number> {
  const rows = await getDb()
    .selectFrom("attachments")
    .select(["id", "key"])
    .where("deleted_at", "is not", null)
    .limit(BATCH)
    .execute();
  const disk = getStorage().disk("attachments");
  let removed = 0;
  for (const row of rows) {
    const key = row["key"];
    if (typeof key !== "string") continue;
    await disk.delete(key);
    removed += 1;
  }
  const ids = rows
    .map((row) => row["id"])
    .filter((id): id is string => typeof id === "string");
  if (ids.length > 0) {
    await getDb().deleteFrom("attachments").where("id", "in", ids).execute();
  }
  return removed;
}

// PurgeAttachmentsTask — nightly cron (03:30) that removes bytes from the
// attachment disk after soft deletion, then hard-deletes the metadata rows.
export const PurgeAttachmentsTask = defineTask({
  schedule: "30 3 * * *",
  description: "Purge files for soft-deleted attachments",
  preventOverlapping: true,
  handler: async (ctx) => {
    try {
      const count = await purgeSoftDeleted();
      ctx.logger.info("purged attachment files", { count });
      return count;
    } catch (error) {
      ctx.logger.warn("attachment purge skipped", {
        error: error instanceof Error ? error.message : String(error),
      });
      return 0;
    }
  },
});
